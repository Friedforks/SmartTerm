import { app, BrowserWindow, dialog, ipcMain, Menu, type WebContents } from "electron";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { runAgentTurn } from "../agent/loop.js";
import { loadConfig, loadSecrets, saveHomeConfig, saveSecrets } from "../config/load.js";
import { appConfigSchema, sshProfileSchema, type AppConfig, type SshProfile } from "../config/schema.js";
import type { AgentMessage, AgentToolCall } from "../providers/agent-provider.js";
import { NodePtySession } from "../pty/session.js";
import { buildSshLaunch } from "../ssh/launch.js";
import {
  createChat,
  deleteChat as deleteStoredChat,
  deriveTitleFromFirstUserMessage,
  listChatSummaries,
  loadChat,
  renameChat as renameStoredChat,
  saveChat,
  type ChatSummary,
  type StoredChat,
} from "../chats/store.js";
import { getProcessCwd } from "../utils/proc-cwd.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface TabKindLocal { type: "local" }
interface TabKindSsh { type: "ssh"; profileId: string; profileName: string }
type TabKind = TabKindLocal | TabKindSsh;

interface SshProbe {
  invoked: { host: string; user?: string; port?: number; identityFile?: string; extraArgs?: string[] };
  startedAt: number;
  bufferStart: number;
  timer: NodeJS.Timeout;
  detachOutput: () => void;
}

interface TabRecord {
  id: string;
  title: string;
  kind: TabKind;
  session: NodePtySession;
  closed: boolean;
  inputLine: string;
  sshProbe: SshProbe | null;
  outputByteCount: number;
}

interface TabSummary {
  id: string;
  title: string;
  kind: "local" | "ssh";
  sshProfileId?: string;
  closed: boolean;
}

let windowRef: BrowserWindow | null = null;
let runtimeConfig: AppConfig = loadConfig().config;
const runtimeApiKeys: { openai?: string; anthropic?: string } = loadRuntimeSecrets();

const tabs = new Map<string, TabRecord>();
let activeTabId: string | null = null;

const chatCache = new Map<string, StoredChat>();
let activeChatId: string | null = null;
let chatBusy = false;

async function createWindow(): Promise<void> {
  runtimeConfig = loadConfig().config;
  Object.assign(runtimeApiKeys, loadRuntimeSecrets());

  windowRef = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1040,
    minHeight: 640,
    title: "AiTerm",
    backgroundColor: "#111315",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  installInputContextMenu(windowRef.webContents);
  if (process.env.AITERM_DEBUG_TERMINAL === "1") {
    windowRef.webContents.on("console-message", (event) => {
      console.log(`[aiterm:renderer:${event.level}] ${event.message}`);
    });
  }

  windowRef.webContents.once("did-finish-load", () => {
    windowRef?.webContents.send("app:status", statusPayload());
  });

  bootstrapDefaultChat();

  await windowRef.loadFile(rendererIndexPath());

  if (process.env.AITERM_DEVTOOLS === "1") {
    windowRef.webContents.openDevTools({ mode: "right" });
  }
}

function bootstrapDefaultChat(): void {
  const summaries = listChatSummaries();
  if (summaries.length === 0) {
    const chat = createChat("New chat");
    saveChat(chat);
    chatCache.set(chat.id, chat);
    activeChatId = chat.id;
    return;
  }

  const first = summaries[0];
  if (!first) {
    return;
  }
  activeChatId = first.id;
  const loaded = loadChat(first.id);
  if (loaded) {
    chatCache.set(loaded.id, loaded);
  }
}

function installInputContextMenu(webContents: WebContents): void {
  webContents.on("context-menu", (_event, params) => {
    if (!params.isEditable) {
      return;
    }

    Menu.buildFromTemplate([
      { role: "cut", enabled: params.editFlags.canCut },
      { role: "copy", enabled: params.editFlags.canCopy },
      { role: "paste", enabled: params.editFlags.canPaste },
      { type: "separator" },
      { role: "selectAll", enabled: params.editFlags.canSelectAll },
    ]).popup({ window: windowRef ?? undefined });
  });
}

app.whenReady().then(() => {
  installMenu();
  void createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

function installMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin"
      ? [{
          label: app.name,
          submenu: [
            { role: "about" as const },
            { type: "separator" as const },
            {
              label: "Settings",
              accelerator: "CommandOrControl+,",
              click: () => windowRef?.webContents.send("settings:open"),
            },
            { type: "separator" as const },
            { role: "quit" as const },
          ],
        }]
      : []),
    {
      label: "File",
      submenu: [
        {
          label: "New Local Tab",
          accelerator: "CommandOrControl+T",
          click: async () => {
            const tab = await openLocalTab();
            activateTab(tab.id);
          },
        },
        {
          label: "New Chat",
          accelerator: "CommandOrControl+N",
          click: () => {
            const chat = createChat("New chat");
            saveChat(chat);
            chatCache.set(chat.id, chat);
            activeChatId = chat.id;
            windowRef?.webContents.send("chats:list", chatsListPayload());
            windowRef?.webContents.send("chats:messages", { chatId: chat.id, messages: [] });
          },
        },
        {
          label: "Settings",
          accelerator: "CommandOrControl+,",
          click: () => windowRef?.webContents.send("settings:open"),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { type: "separator" },
        { role: "selectAll" },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on("window-all-closed", () => {
  for (const tab of tabs.values()) {
    try {
      tab.session.kill();
    } catch {
      // ignore
    }
  }
  tabs.clear();

  if (process.platform !== "darwin") {
    app.quit();
  }
});

async function openLocalTab(): Promise<TabRecord> {
  const id = randomUUID();
  const session = new NodePtySession({
    profile: runtimeConfig.shellProfile,
    cwd: initialShellCwd(),
    env: process.env,
  });

  const record: TabRecord = {
    id,
    title: "Local",
    kind: { type: "local" },
    session,
    closed: false,
    inputLine: "",
    sshProbe: null,
    outputByteCount: 0,
  };

  wireSession(record);
  await session.start();
  tabs.set(id, record);
  broadcastTabs();
  setTimeout(() => {
    if (!record.closed) {
      record.session.write("\r");
    }
  }, 250);
  return record;
}

async function openSshTab(profileId: string): Promise<TabRecord> {
  const profile = runtimeConfig.sshProfiles.find((p) => p.id === profileId);
  if (!profile) {
    throw new Error(`SSH profile not found: ${profileId}`);
  }

  const launch = buildSshLaunch(profile);
  const id = randomUUID();
  const session = new NodePtySession({
    profile: runtimeConfig.shellProfile,
    cwd: initialShellCwd(),
    env: process.env,
    launchOverride: { executable: launch.executable, args: launch.args },
  });

  const record: TabRecord = {
    id,
    title: profile.name,
    kind: { type: "ssh", profileId: profile.id, profileName: profile.name },
    session,
    closed: false,
    inputLine: "",
    sshProbe: null,
    outputByteCount: 0,
  };

  wireSession(record);
  await session.start();

  if (profile.password) {
    setupPasswordAutofill(record, profile.password);
  }

  tabs.set(id, record);
  broadcastTabs();
  return record;
}

function setupPasswordAutofill(record: TabRecord, password: string): void {
  const passwordPromptPattern = /(?:[Pp]assword|[Pp]assphrase)[^\r\n]*:\s*$/;
  let attempts = 0;
  let recent = "";

  const detach = record.session.onOutput((event) => {
    if (attempts >= 3 || record.closed) {
      return;
    }
    recent = (recent + event.data).slice(-512);
    if (passwordPromptPattern.test(recent)) {
      attempts += 1;
      recent = "";
      setTimeout(() => {
        if (!record.closed) {
          record.session.write(`${password}\n`);
        }
      }, 80);
    }
  });

  setTimeout(() => {
    try { detach(); } catch { /* ignore */ }
  }, 60_000);
}

function wireSession(record: TabRecord): void {
  record.session.onOutput((event) => {
    record.outputByteCount += event.data.length;
    if (process.env.AITERM_DEBUG_TERMINAL === "1") {
      console.log(`[aiterm:terminal:data] tab=${record.id} bytes=${event.data.length} preview=${JSON.stringify(event.data.slice(0, 80))}`);
    }
    windowRef?.webContents.send("terminal:data", { tabId: record.id, data: event.data });
  });

  record.session.onExit((event) => {
    record.closed = true;
    cancelSshProbe(record, false);
    windowRef?.webContents.send("terminal:exit", {
      tabId: record.id,
      exitCode: event.exitCode,
      signal: event.signal,
    });
    broadcastTabs();
  });
}

function broadcastTabs(): void {
  if (!windowRef) {
    return;
  }
  windowRef.webContents.send("tabs:list", tabsListPayload());
}

function tabsListPayload(): { tabs: TabSummary[]; activeId: string | null } {
  const list: TabSummary[] = [];
  for (const tab of tabs.values()) {
    list.push(summarizeTab(tab));
  }
  return { tabs: list, activeId: activeTabId };
}

function summarizeTab(tab: TabRecord): TabSummary {
  if (tab.kind.type === "local") {
    return { id: tab.id, title: tab.title, kind: "local", closed: tab.closed };
  }
  return {
    id: tab.id,
    title: tab.title,
    kind: "ssh",
    sshProfileId: tab.kind.profileId,
    closed: tab.closed,
  };
}

function activateTab(tabId: string): void {
  if (!tabs.has(tabId)) {
    return;
  }
  activeTabId = tabId;
  broadcastTabs();
}

function closeTab(tabId: string): void {
  const tab = tabs.get(tabId);
  if (!tab) {
    return;
  }

  try {
    tab.session.kill();
  } catch {
    // ignore
  }
  tabs.delete(tabId);

  if (activeTabId === tabId) {
    const next = tabs.values().next().value;
    activeTabId = next ? next.id : null;
  }

  broadcastTabs();
}

ipcMain.handle("tabs:list", () => tabsListPayload());

ipcMain.handle("tabs:create", async (_event, payload: { kind: "local" } | { kind: "ssh"; profileId: string }) => {
  if (payload.kind === "ssh") {
    const tab = await openSshTab(payload.profileId);
    activateTab(tab.id);
    return summarizeTab(tab);
  }

  const tab = await openLocalTab();
  activateTab(tab.id);
  return summarizeTab(tab);
});

ipcMain.handle("tabs:close", (_event, tabId: string) => {
  closeTab(tabId);
  return tabsListPayload();
});

ipcMain.handle("tabs:activate", (_event, tabId: string) => {
  activateTab(tabId);
  return tabsListPayload();
});

ipcMain.on("terminal:write", (_event, payload: { tabId: string; data: string }) => {
  const tab = tabs.get(payload.tabId);
  if (!tab || tab.closed) {
    return;
  }
  if (tab.kind.type === "local") {
    ingestUserInput(tab, payload.data);
  }
  tab.session.write(payload.data);
});

function ingestUserInput(tab: TabRecord, data: string): void {
  for (let i = 0; i < data.length; i += 1) {
    const ch = data[i];
    if (ch === undefined) continue;
    const code = ch.charCodeAt(0);

    if (ch === "\r" || ch === "\n") {
      const line = tab.inputLine.trim();
      tab.inputLine = "";
      if (line) {
        onUserLine(tab, line);
      }
      continue;
    }

    if (ch === "\x7f" || ch === "\b") {
      tab.inputLine = tab.inputLine.slice(0, -1);
      continue;
    }

    if (ch === "\x03" || ch === "\x04" || ch === "\x15") {
      tab.inputLine = "";
      continue;
    }

    if (ch === "\x1b") {
      // Skip a plausible CSI/ESC sequence: ESC [ params letter
      if (data[i + 1] === "[") {
        i += 2;
        while (i < data.length) {
          const c = data[i];
          if (!c) break;
          if (/[A-Za-z~]/.test(c)) {
            break;
          }
          i += 1;
        }
      }
      continue;
    }

    if (code < 32) {
      continue;
    }

    tab.inputLine += ch;
  }
}

function onUserLine(tab: TabRecord, line: string): void {
  if (tab.sshProbe) {
    return;
  }

  const parsed = parseSshInvocation(line);
  if (!parsed) {
    return;
  }

  if (profileAlreadyExists(parsed)) {
    return;
  }

  startSshProbe(tab, parsed);
}

interface SshInvocation {
  host: string;
  user?: string;
  port?: number;
  identityFile?: string;
  extraArgs?: string[];
}

function parseSshInvocation(line: string): SshInvocation | null {
  const tokens = tokenizeShellLine(line);
  if (!tokens || tokens.length < 2) {
    return null;
  }

  if (tokens[0] !== "ssh") {
    return null;
  }

  let host: string | undefined;
  let user: string | undefined;
  let port: number | undefined;
  let identityFile: string | undefined;
  const extraArgs: string[] = [];

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined) continue;

    if (host) {
      // Tokens after the destination are the remote command; ignore.
      break;
    }

    if (token === "-p" && tokens[i + 1]) {
      port = Number(tokens[i + 1]);
      i += 1;
      continue;
    }

    if (token === "-i" && tokens[i + 1]) {
      identityFile = tokens[i + 1];
      i += 1;
      continue;
    }

    if (token === "-l" && tokens[i + 1]) {
      user = tokens[i + 1];
      i += 1;
      continue;
    }

    if (token.startsWith("-")) {
      // Flags we don't specifically handle; record as extra arg if it likely takes a value we skip.
      extraArgs.push(token);
      if ((token === "-J" || token === "-F" || token === "-o" || token === "-b" || token === "-c") && tokens[i + 1]) {
        extraArgs.push(tokens[i + 1]!);
        i += 1;
      }
      continue;
    }

    const atMatch = token.match(/^([^@]+)@(.+)$/);
    if (atMatch) {
      user = user ?? atMatch[1];
      host = atMatch[2];
    } else {
      host = token;
    }
  }

  if (!host) {
    return null;
  }

  const invocation: SshInvocation = { host };
  if (user) invocation.user = user;
  if (port && Number.isFinite(port)) invocation.port = port;
  if (identityFile) invocation.identityFile = identityFile;
  if (extraArgs.length > 0) invocation.extraArgs = extraArgs;
  return invocation;
}

function tokenizeShellLine(line: string): string[] | null {
  const tokens: string[] = [];
  let current = "";
  let quote: "" | "'" | '"' = "";
  let escape = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === undefined) continue;

    if (escape) {
      current += ch;
      escape = false;
      continue;
    }

    if (ch === "\\" && quote !== "'") {
      escape = true;
      continue;
    }

    if (quote) {
      if (ch === quote) {
        quote = "";
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (ch === " " || ch === "\t") {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }

    current += ch;
  }

  if (quote) {
    return null;
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return tokens;
}

function profileAlreadyExists(inv: SshInvocation): boolean {
  return runtimeConfig.sshProfiles.some((profile) => {
    if (profile.host !== inv.host) return false;
    if ((profile.user || "") !== (inv.user || "")) return false;
    if ((profile.port || 22) !== (inv.port || 22)) return false;
    return true;
  });
}

function startSshProbe(tab: TabRecord, inv: SshInvocation): void {
  const failurePattern = /Permission denied|Connection refused|Connection timed out|Connection closed by|Host key verification failed|could not resolve hostname|Name or service not known|ssh: connect to host \S+ port \d+: |No route to host|ssh: Could not resolve|REMOTE HOST IDENTIFICATION HAS CHANGED/i;
  const passwordPromptPattern = /(?:[Pp]assword|[Pp]assphrase)[^\r\n]*:\s*$/;

  let resolved = false;
  let buffer = "";
  let settledTimer: NodeJS.Timeout | null = null;

  const stripAnsi = (s: string): string => s.replace(/\x1b\[[\d;?]*[A-Za-z]/g, "");

  const finish = (success: boolean): void => {
    if (resolved) return;
    resolved = true;
    if (settledTimer) {
      clearTimeout(settledTimer);
      settledTimer = null;
    }
    cancelSshProbe(tab, !success);
    if (!success) return;

    const suggestedName = inv.user ? `${inv.user}@${inv.host}` : inv.host;
    windowRef?.webContents.send("ssh:suggest-save", {
      host: inv.host,
      user: inv.user,
      port: inv.port,
      identityFile: inv.identityFile,
      extraArgs: inv.extraArgs,
      suggestedName,
    });
  };

  const detachOutput = tab.session.onOutput((event) => {
    if (resolved) return;
    buffer = (buffer + event.data).slice(-3000);
    const clean = stripAnsi(buffer);

    if (failurePattern.test(clean)) {
      finish(false);
      return;
    }

    const trailingLines = clean.split(/\r?\n/).slice(-3).join("\n");
    if (passwordPromptPattern.test(trailingLines)) {
      // Don't trigger while waiting for the user to type a password / passphrase.
      if (settledTimer) {
        clearTimeout(settledTimer);
        settledTimer = null;
      }
      return;
    }

    if (settledTimer) clearTimeout(settledTimer);
    settledTimer = setTimeout(() => {
      if (resolved) return;
      const recheck = stripAnsi(buffer);
      if (failurePattern.test(recheck)) {
        finish(false);
        return;
      }
      finish(true);
    }, 5000);
  });

  const timer = setTimeout(() => {
    if (!resolved) finish(false);
  }, 90_000);

  tab.sshProbe = {
    invoked: inv,
    startedAt: Date.now(),
    bufferStart: tab.outputByteCount,
    timer,
    detachOutput,
  };
}

function cancelSshProbe(tab: TabRecord, _failureDetected: boolean): void {
  if (!tab.sshProbe) return;
  const probe = tab.sshProbe;
  tab.sshProbe = null;
  clearTimeout(probe.timer);
  try { probe.detachOutput(); } catch { /* ignore */ }
}

ipcMain.on("terminal:resize", (_event, payload: { tabId: string; cols: number; rows: number }) => {
  const tab = tabs.get(payload.tabId);
  if (!tab || tab.closed) {
    return;
  }
  tab.session.resize(payload.cols, payload.rows);
});

ipcMain.on("terminal:ready", (_event, payload: { tabId: string }) => {
  // No-op: previously wrote `\r` to force a prompt repaint, but that injected
  // a phantom Enter every time the user switched tabs. The initial prompt is
  // already triggered at tab creation (see openLocalTab).
  void payload;
});

ipcMain.handle("chats:list", () => chatsListPayload());

ipcMain.handle("chats:create", (_event, title?: string) => {
  const chat = createChat(title);
  saveChat(chat);
  chatCache.set(chat.id, chat);
  activeChatId = chat.id;
  return { summary: summarizeChat(chat), activeId: activeChatId };
});

ipcMain.handle("chats:activate", (_event, chatId: string) => {
  if (!chatCache.has(chatId)) {
    const loaded = loadChat(chatId);
    if (!loaded) {
      return { messages: [], activeId: activeChatId };
    }
    chatCache.set(chatId, loaded);
  }
  activeChatId = chatId;
  const chat = chatCache.get(chatId)!;
  return { messages: chat.messages, activeId: chatId };
});

ipcMain.handle("chats:rename", (_event, payload: { id: string; title: string }) => {
  const updated = renameStoredChat(payload.id, payload.title);
  if (updated) {
    chatCache.set(updated.id, updated);
  }
  return chatsListPayload();
});

ipcMain.handle("chats:delete", (_event, chatId: string) => {
  deleteStoredChat(chatId);
  chatCache.delete(chatId);

  if (activeChatId === chatId) {
    const summaries = listChatSummaries();
    if (summaries.length > 0 && summaries[0]) {
      activeChatId = summaries[0].id;
    } else {
      const replacement = createChat("New chat");
      saveChat(replacement);
      chatCache.set(replacement.id, replacement);
      activeChatId = replacement.id;
    }
  }

  return chatsListPayload();
});

ipcMain.handle("ssh:list", () => runtimeConfig.sshProfiles);

ipcMain.handle("ssh:save", async (_event, profile: unknown) => {
  const parsed = sshProfileSchema.safeParse({
    ...(profile as Record<string, unknown>),
    id: ((profile as { id?: string })?.id) || randomUUID(),
  });

  if (!parsed.success) {
    throw new Error(`Invalid SSH profile: ${parsed.error.issues.map((i) => i.message).join(", ")}`);
  }

  const next: SshProfile[] = [...runtimeConfig.sshProfiles.filter((p) => p.id !== parsed.data.id), parsed.data];
  runtimeConfig = appConfigSchema.parse({ ...runtimeConfig, sshProfiles: next });
  await saveHomeConfig(runtimeConfig);
  return runtimeConfig.sshProfiles;
});

ipcMain.handle("ssh:delete", async (_event, id: string) => {
  const next = runtimeConfig.sshProfiles.filter((p) => p.id !== id);
  runtimeConfig = appConfigSchema.parse({ ...runtimeConfig, sshProfiles: next });
  await saveHomeConfig(runtimeConfig);
  return runtimeConfig.sshProfiles;
});

ipcMain.handle("ssh:pick-identity", async () => {
  if (!windowRef) {
    return null;
  }

  const sshDir = path.join(homedir(), ".ssh");

  const result = await dialog.showOpenDialog(windowRef, {
    title: "Select SSH identity file",
    defaultPath: sshDir,
    properties: ["openFile", "showHiddenFiles", "treatPackageAsDirectory"],
    filters: [
      { name: "Private keys", extensions: ["pem", "key", "pub"] },
      { name: "All files", extensions: ["*"] },
    ],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return result.filePaths[0];
});

function chatsListPayload(): { chats: ChatSummary[]; activeId: string | null } {
  return { chats: listChatSummaries(), activeId: activeChatId };
}

function summarizeChat(chat: StoredChat): ChatSummary {
  return {
    id: chat.id,
    title: chat.title,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    messageCount: chat.messages.length,
  };
}

ipcMain.handle("chat:ask", async (_event, message: string) => {
  if (chatBusy) {
    return { provider: "system", text: "Already processing a previous request. Please wait." };
  }

  chatBusy = true;

  try {
    return await handleAgentTurn(message);
  } finally {
    chatBusy = false;
  }
});

async function handleAgentTurn(message: string): Promise<{ provider: string; text: string }> {
  const tab = activeTabId ? tabs.get(activeTabId) : null;
  if (!tab || tab.closed) {
    throw new Error("No active terminal tab to run commands in. Open a tab first.");
  }

  if (!activeChatId) {
    const chat = createChat("New chat");
    saveChat(chat);
    chatCache.set(chat.id, chat);
    activeChatId = chat.id;
  }

  const chat = loadOrCreateChat(activeChatId);

  const shellCwd = await resolveTabCwd(tab);
  const recentMainOutput = tab.session.getRecentOutput(6000);

  const result = await runAgentTurn({
    userMessage: message,
    history: chat.messages,
    cwd: shellCwd,
    shellExecutable: tab.session.metadata?.shellExecutable ?? "unknown",
    recentMainShellOutput: recentMainOutput,
    config: runtimeConfig,
    apiKeys: runtimeApiKeys,
    events: {
      onAssistantText: (text) => {
        if (text.trim()) {
          windowRef?.webContents.send("agent:text", { chatId: chat.id, text });
        }
      },
      onToolCall: (call) => {
        windowRef?.webContents.send("agent:tool_call", {
          chatId: chat.id,
          id: call.id,
          command: typeof call.arguments.command === "string" ? call.arguments.command : "",
          reason: typeof call.arguments.reason === "string" ? call.arguments.reason : "",
        });
      },
      onToolResult: (call, outcome) => {
        if ("rejected" in outcome) {
          windowRef?.webContents.send("agent:tool_result", {
            chatId: chat.id,
            id: call.id,
            rejected: true,
          });
          return;
        }

        windowRef?.webContents.send("agent:tool_result", {
          chatId: chat.id,
          id: call.id,
          exitCode: outcome.exitCode,
          output: outcome.output,
          timedOut: outcome.timedOut,
          durationMs: outcome.durationMs,
        });
      },
      onNotice: (text) => {
        windowRef?.webContents.send("agent:notice", { chatId: chat.id, text });
      },
      onError: (error) => {
        windowRef?.webContents.send("agent:notice", { chatId: chat.id, text: `Error: ${error.message}` });
      },
    },
    approveCommand: resolveApprover(runtimeConfig.approvalMode),
    runBash: async ({ command, timeoutSeconds }) => {
      const timeoutMs = Math.max(1000, (timeoutSeconds ?? 45) * 1000);
      const execution = await tab.session.runCommand(command, {
        timeoutMs,
        maxOutputChars: 60_000,
      });

      return {
        output: execution.cleanOutput,
        exitCode: execution.exitCode,
        timedOut: execution.timedOut,
        durationMs: execution.durationMs,
      };
    },
  });

  chat.messages = trimHistory(result.updatedHistory);
  chat.updatedAt = new Date().toISOString();
  if (chat.title === "New chat" || !chat.title) {
    chat.title = deriveTitleFromFirstUserMessage(chat);
  }
  saveChat(chat);
  chatCache.set(chat.id, chat);

  windowRef?.webContents.send("chats:list", chatsListPayload());

  return { provider: result.provider, text: result.finalText };
}

function loadOrCreateChat(id: string): StoredChat {
  const cached = chatCache.get(id);
  if (cached) {
    return cached;
  }

  const loaded = loadChat(id);
  if (loaded) {
    chatCache.set(id, loaded);
    return loaded;
  }

  const fresh = createChat("New chat");
  fresh.id = id;
  saveChat(fresh);
  chatCache.set(id, fresh);
  return fresh;
}

function trimHistory(history: AgentMessage[]): AgentMessage[] {
  const maxMessages = 200;

  if (history.length <= maxMessages) {
    return history;
  }

  return history.slice(history.length - maxMessages);
}

async function resolveTabCwd(tab: TabRecord): Promise<string> {
  if (tab.kind.type === "ssh") {
    return "(remote)";
  }

  const pid = tab.session.metadata?.pid;
  if (pid) {
    const viaProc = await getProcessCwd(pid);
    if (viaProc) {
      return viaProc;
    }
  }
  return initialShellCwd();
}

function rendererIndexPath(): string {
  // __dirname is .../dist/gui when the main process runs.
  // Vite emits the built renderer to dist/gui/renderer/index.html.
  const fromDist = path.resolve(__dirname, "renderer", "index.html");
  if (!app.isPackaged) {
    return fromDist;
  }
  return path.join(app.getAppPath(), "dist", "gui", "renderer", "index.html");
}

function initialShellCwd(): string {
  return app.isPackaged ? homedir() : process.cwd();
}

function resolveApprover(mode: AppConfig["approvalMode"]): ((call: AgentToolCall) => Promise<boolean>) | undefined {
  if (mode === "full-auto") {
    return undefined;
  }

  if (mode === "locked") {
    return async (call) => {
      windowRef?.webContents.send("agent:notice", {
        chatId: activeChatId,
        text: `Approval mode is 'locked' — skipped \`${truncateForNotice(String(call.arguments.command ?? ""))}\`.`,
      });
      return false;
    };
  }

  if (mode === "balanced") {
    return async (call) => {
      const command = typeof call.arguments.command === "string" ? call.arguments.command : "";
      if (isReadOnlyCommand(command)) {
        return true;
      }
      return approveCommand(call);
    };
  }

  return async (call) => approveCommand(call);
}

function truncateForNotice(text: string): string {
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

function isReadOnlyCommand(command: string): boolean {
  const trimmed = command.trim();
  if (!trimmed) {
    return false;
  }

  if (/[;&|><`$()]/.test(trimmed) && !/^git\s+--no-pager\s+\w+(\s|$)/.test(trimmed)) {
    return false;
  }

  const head = trimmed.split(/\s+/, 1)[0] ?? "";
  const readOnly = new Set([
    "ls", "pwd", "echo", "cat", "head", "tail", "less", "more",
    "wc", "grep", "rg", "find", "tree", "stat", "file",
    "du", "df", "ps", "top", "uname", "whoami", "hostname", "uptime",
    "env", "printenv", "which", "type", "history",
    "git", "node", "npm", "pnpm", "yarn",
  ]);

  if (!readOnly.has(head)) {
    return false;
  }

  if (head === "git" && /^git\s+(add|commit|push|pull|checkout|reset|rebase|merge|cherry-pick|clean|stash\s+(drop|clear)|worktree\s+remove)\b/.test(trimmed)) {
    return false;
  }

  if ((head === "npm" || head === "pnpm" || head === "yarn") && !/\b(list|ls|view|show|info|outdated|why|audit|doctor|run(\s|$))\b/.test(trimmed)) {
    return false;
  }

  if ((head === "node" || head === "npm" || head === "pnpm" || head === "yarn") && / > /.test(trimmed)) {
    return false;
  }

  return true;
}

const pendingApprovals = new Map<string, (approved: boolean) => void>();

ipcMain.handle("agent:approval_response", (_event, payload: { id: string; approved: boolean }) => {
  const resolver = pendingApprovals.get(payload.id);
  if (!resolver) {
    return { ok: false };
  }
  pendingApprovals.delete(payload.id);
  resolver(Boolean(payload.approved));
  return { ok: true };
});

async function approveCommand(call: AgentToolCall): Promise<boolean> {
  if (!windowRef) {
    return false;
  }

  const command = typeof call.arguments.command === "string" ? call.arguments.command : "";
  const reason = typeof call.arguments.reason === "string" ? call.arguments.reason : "";

  return new Promise<boolean>((resolve) => {
    pendingApprovals.set(call.id, resolve);

    windowRef?.webContents.send("agent:approval_request", {
      chatId: activeChatId,
      id: call.id,
      command,
      reason,
    });

    // Hard timeout — if no answer in 5 minutes, treat as Skip so the agent can move on.
    setTimeout(() => {
      if (pendingApprovals.has(call.id)) {
        pendingApprovals.delete(call.id);
        resolve(false);
      }
    }, 5 * 60 * 1000);
  });
}

ipcMain.handle("settings:get", () => {
  return {
    ...statusPayload(),
    openaiApiKey: runtimeApiKeys.openai ? maskKey(runtimeApiKeys.openai) : "",
    anthropicApiKey: runtimeApiKeys.anthropic ? maskKey(runtimeApiKeys.anthropic) : "",
  };
});

ipcMain.handle("settings:save", async (_event, patch: Record<string, unknown>) => {
  const nextConfig = appConfigSchema.parse({
    ...runtimeConfig,
    defaultProvider: typeof patch.defaultProvider === "string" ? patch.defaultProvider : runtimeConfig.defaultProvider,
    defaultModel: typeof patch.defaultModel === "string" && patch.defaultModel.trim() ? patch.defaultModel.trim() : runtimeConfig.defaultModel,
    approvalMode: typeof patch.approvalMode === "string" ? patch.approvalMode : runtimeConfig.approvalMode,
  });

  runtimeConfig = nextConfig;

  updateKey("openai", patch.openaiApiKey);
  updateKey("anthropic", patch.anthropicApiKey);
  await saveHomeConfig(runtimeConfig);
  await saveSecrets(runtimeApiKeys);

  const payload = statusPayload();
  windowRef?.webContents.send("app:status", payload);

  return payload;
});

function updateKey(provider: "openai" | "anthropic", value: unknown): void {
  if (typeof value !== "string") {
    return;
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.includes("*")) {
    return;
  }

  runtimeApiKeys[provider] = trimmed;
}

function statusPayload() {
  return {
    provider: runtimeConfig.defaultProvider,
    model: runtimeConfig.defaultModel,
    approvalMode: runtimeConfig.approvalMode,
    hasOpenAIKey: Boolean(runtimeApiKeys.openai),
    hasAnthropicKey: Boolean(runtimeApiKeys.anthropic),
  };
}

function maskKey(key: string): string {
  if (key.length <= 8) {
    return "********";
  }

  return `${key.slice(0, 4)}${"*".repeat(Math.min(12, key.length - 8))}${key.slice(-4)}`;
}

function loadRuntimeSecrets(): { openai?: string; anthropic?: string } {
  const persistedSecrets = loadSecrets();

  return {
    openai: process.env.OPENAI_API_KEY ?? persistedSecrets.openai,
    anthropic: process.env.ANTHROPIC_API_KEY ?? persistedSecrets.anthropic,
  };
}
