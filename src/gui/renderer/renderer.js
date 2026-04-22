const terminalFontSettings = {
  fontFamily: localStorage.getItem("aiterm.terminalFontFamily") || 'Menlo, Monaco, "Courier New", monospace',
  fontSize: Number(localStorage.getItem("aiterm.terminalFontSize") || "13"),
  lineHeight: Number(localStorage.getItem("aiterm.terminalLineHeight") || "1.1"),
  lineWrap: localStorage.getItem("aiterm.terminalLineWrap") !== "false",
  unwrapCols: Number(localStorage.getItem("aiterm.terminalUnwrapCols") || "240"),
};

const terminalStack = document.getElementById("terminalStack");
const tabBar = document.getElementById("tabBar");
const newTabButton = document.getElementById("newTabButton");
const newTabMenu = document.getElementById("newTabMenu");
const modelLabel = document.getElementById("modelLabel");
const keyStatus = document.getElementById("keyStatus");
const settingsButton = document.getElementById("settingsButton");
const settingsDialog = document.getElementById("settingsDialog");
const settingsForm = document.getElementById("settingsForm");
const closeSettings = document.getElementById("closeSettings");
const cancelSettings = document.getElementById("cancelSettings");
const providerSelect = document.getElementById("providerSelect");
const modelInput = document.getElementById("modelInput");
const approvalSelect = document.getElementById("approvalSelect");
const openaiKeyInput = document.getElementById("openaiKeyInput");
const anthropicKeyInput = document.getElementById("anthropicKeyInput");
const terminalFontFamily = document.getElementById("terminalFontFamily");
const terminalFontSize = document.getElementById("terminalFontSize");
const terminalLineHeight = document.getElementById("terminalLineHeight");
const terminalLineWrap = document.getElementById("terminalLineWrap");
const terminalUnwrapCols = document.getElementById("terminalUnwrapCols");
const settingsTabs = document.querySelectorAll(".settings-tab");
const settingsPanes = document.querySelectorAll(".settings-pane");

const chatsListEl = document.getElementById("chatsList");
const newChatButton = document.getElementById("newChatButton");
const chatTitleEl = document.getElementById("chatTitle");
const renameChatButton = document.getElementById("renameChatButton");
const renameChatForm = document.getElementById("renameChatForm");
const renameChatInput = document.getElementById("renameChatInput");
const cancelRenameChat = document.getElementById("cancelRenameChat");
const deleteChatButton = document.getElementById("deleteChatButton");
const messagesEl = document.getElementById("messages");
const form = document.getElementById("chatForm");
const promptInput = document.getElementById("prompt");

const sshListEl = document.getElementById("sshList");
const sshNewButton = document.getElementById("sshNewButton");
const sshEditor = document.getElementById("sshEditor");
const sshBrowseIdentity = document.getElementById("sshBrowseIdentity");

const appShell = document.getElementById("appShell");
const chatsRegion = document.getElementById("chatsRegion");
const collapseSidebarButton = document.getElementById("collapseSidebarButton");
const showSidebarButton = document.getElementById("showSidebarButton");
const floatingShowSidebarButton = document.getElementById("floatingShowSidebarButton");
const dividerLeft = document.getElementById("dividerLeft");
const dividerRight = document.getElementById("dividerRight");

const sshSuggestionBanner = document.getElementById("sshSuggestionBanner");
const sshSuggestionText = document.getElementById("sshSuggestionText");
const sshSuggestionSave = document.getElementById("sshSuggestionSave");
const sshSuggestionDismiss = document.getElementById("sshSuggestionDismiss");
let pendingSshSuggestion = null;
// Panel sizing + sidebar state restored from localStorage.
const persistedChatsWidth = Number(localStorage.getItem("aiterm.chatsWidth")) || 220;
const persistedChatWidth = Number(localStorage.getItem("aiterm.chatWidth")) || 400;
const sidebarCollapsed = localStorage.getItem("aiterm.sidebarCollapsed") === "true";
document.documentElement.style.setProperty("--chats-width", `${persistedChatsWidth}px`);
document.documentElement.style.setProperty("--chat-width", `${persistedChatWidth}px`);
if (sidebarCollapsed) {
  appShell.dataset.sidebarCollapsed = "true";
  showSidebarButton.hidden = false;
  floatingShowSidebarButton.hidden = false;
}

const sshFields = {
  id: document.getElementById("sshId"),
  name: document.getElementById("sshName"),
  host: document.getElementById("sshHost"),
  port: document.getElementById("sshPort"),
  user: document.getElementById("sshUser"),
  identity: document.getElementById("sshIdentity"),
  password: document.getElementById("sshPassword"),
  extraArgs: document.getElementById("sshExtraArgs"),
  startup: document.getElementById("sshStartup"),
};
const sshSaveButton = document.getElementById("sshSave");
const sshCancelButton = document.getElementById("sshCancel");

// State
const tabEntries = new Map(); // tabId -> { terminal, fitAddon, element, closed }
let activeTabId = null;
let chatSummaries = [];
let activeChatId = null;
let sshProfiles = [];
const toolCallNodes = new Map(); // id -> element (for current chat render)
let currentAssistantNode = null;
let welcomeAdded = false;

// --------- Terminal management ---------

function getOrCreateTerminal(tabId) {
  let entry = tabEntries.get(tabId);
  if (entry) {
    return entry;
  }

  console.log("[aiterm] creating terminal for tab", tabId, "stack rect=",
    terminalStack.getBoundingClientRect());

  const element = document.createElement("div");
  element.className = "tab-terminal";
  element.dataset.tabId = tabId;
  terminalStack.appendChild(element);

  console.log("[aiterm] tab-terminal rect=", element.getBoundingClientRect());

  const terminal = new Terminal({
    cursorBlink: true,
    convertEol: true,
    fontFamily: terminalFontSettings.fontFamily,
    fontSize: terminalFontSettings.fontSize,
    lineHeight: terminalFontSettings.lineHeight,
    theme: {
      background: "#111315",
      foreground: "#eef1f2",
      cursor: "#ffffff",
      selectionBackground: "#375a62",
    },
  });

  const fitAddon = new FitAddon.FitAddon();
  terminal.loadAddon(fitAddon);
  terminal.open(element);

  console.log("[aiterm] xterm opened. cols=", terminal.cols, "rows=", terminal.rows);

  terminal.onData((data) => {
    window.aiterm.writeTerminal(tabId, data);
  });

  entry = { terminal, fitAddon, element, closed: false };
  tabEntries.set(tabId, entry);

  applyWrapMode(tabId);
  console.log("[aiterm] after applyWrapMode. cols=", terminal.cols, "rows=", terminal.rows);
  return entry;
}

function removeTerminal(tabId) {
  const entry = tabEntries.get(tabId);
  if (!entry) {
    return;
  }
  try {
    entry.terminal.dispose();
  } catch {
    // ignore
  }
  entry.element.remove();
  tabEntries.delete(tabId);
}

function applyWrapMode(tabId) {
  const entry = tabEntries.get(tabId);
  if (!entry) {
    return;
  }

  // Layout may not be settled yet (especially right after creating the element).
  // Defer two frames so the browser has computed final grid sizes before we call .fit().
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!tabEntries.has(tabId)) return;
    const stackRect = terminalStack.getBoundingClientRect();
    const elRect = entry.element.getBoundingClientRect();
    const tr = document.querySelector(".terminal-region").getBoundingClientRect();
    const as = document.getElementById("appShell").getBoundingClientRect();
    console.log("[aiterm] applyWrapMode tab=", tabId,
      "appShell=", as.width.toFixed(0), "x", as.height.toFixed(0),
      "termRegion=", tr.width.toFixed(0), "x", tr.height.toFixed(0),
      "stack=", stackRect.width.toFixed(0), "x", stackRect.height.toFixed(0),
      "el=", elRect.width.toFixed(0), "x", elRect.height.toFixed(0));

    if (terminalFontSettings.lineWrap) {
      entry.element.classList.remove("unwrapped");
      try {
        entry.fitAddon.fit();
      } catch (error) {
        console.warn("fitAddon.fit failed", error);
      }
    } else {
      entry.element.classList.add("unwrapped");
      const proposed = entry.fitAddon.proposeDimensions();
      const rows = proposed && Number.isFinite(proposed.rows) && proposed.rows > 0 ? proposed.rows : entry.terminal.rows || 24;
      const cols = Math.max(80, Math.floor(terminalFontSettings.unwrapCols) || 240);
      entry.terminal.resize(cols, rows);
    }

    console.log("[aiterm] post-fit cols=", entry.terminal.cols, "rows=", entry.terminal.rows);
    window.aiterm.resizeTerminal(tabId, entry.terminal.cols, entry.terminal.rows);
  }));
}

function applyWrapModeAll() {
  for (const id of tabEntries.keys()) {
    applyWrapMode(id);
  }
}

function showTab(tabId) {
  for (const [id, entry] of tabEntries) {
    const visible = id === tabId;
    entry.element.classList.toggle("active", visible);
    if (visible) {
      applyWrapMode(id);
      entry.terminal.focus();
      setTimeout(() => {
        window.aiterm.terminalReady(id);
      }, 120);
    }
  }
}

window.aiterm.onTerminalData(({ tabId, data }) => {
  console.log("[aiterm] terminal:data", tabId, "len=", data.length, "preview=", data.slice(0, 60));
  const entry = getOrCreateTerminal(tabId);
  entry.terminal.write(data);
});

window.aiterm.onTerminalExit(({ tabId }) => {
  const entry = tabEntries.get(tabId);
  if (entry) {
    entry.closed = true;
    entry.terminal.write("\r\n\x1b[90m[session ended]\x1b[0m\r\n");
  }
});

window.addEventListener("resize", applyWrapModeAll);

const stackResizeObserver = new ResizeObserver(() => {
  for (const [id, entry] of tabEntries) {
    if (entry.element.classList.contains("active")) {
      try { entry.fitAddon.fit(); } catch { /* ignore */ }
      window.aiterm.resizeTerminal(id, entry.terminal.cols, entry.terminal.rows);
    }
  }
});
stackResizeObserver.observe(terminalStack);

// --------- Tabs UI ---------

window.aiterm.onTabsList(renderTabs);

function renderTabs(payload) {
  const tabs = payload?.tabs || [];
  activeTabId = payload?.activeId || null;

  tabBar.innerHTML = "";

  const knownIds = new Set(tabs.map((t) => t.id));
  for (const id of Array.from(tabEntries.keys())) {
    if (!knownIds.has(id)) {
      removeTerminal(id);
    }
  }

  for (const tab of tabs) {
    getOrCreateTerminal(tab.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tab" + (tab.id === activeTabId ? " active" : "") + (tab.closed ? " closed" : "");
    button.dataset.tabId = tab.id;

    const icon = tab.kind === "ssh" ? "↗ " : "";
    const label = document.createElement("span");
    label.className = "tab-label";
    label.textContent = `${icon}${tab.title}${tab.closed ? " (closed)" : ""}`;
    button.appendChild(label);

    const close = document.createElement("span");
    close.className = "tab-close";
    close.textContent = "×";
    close.title = "Close tab";
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      void window.aiterm.closeTab(tab.id);
    });
    button.appendChild(close);

    button.addEventListener("click", () => {
      void window.aiterm.activateTab(tab.id);
    });

    tabBar.appendChild(button);
  }

  if (activeTabId) {
    showTab(activeTabId);
  }
}

newTabButton.addEventListener("click", async () => {
  sshProfiles = (await window.aiterm.listSshProfiles()) || [];
  openNewTabMenu();
});

function openNewTabMenu() {
  newTabMenu.innerHTML = "";

  const localBtn = makeMenuItem("Local shell", async () => {
    closeNewTabMenu();
    await window.aiterm.createTab({ kind: "local" });
  });
  newTabMenu.appendChild(localBtn);

  if (sshProfiles.length > 0) {
    const divider = document.createElement("div");
    divider.className = "popover-divider";
    newTabMenu.appendChild(divider);
  }

  for (const profile of sshProfiles) {
    const item = makeMenuItem(`SSH: ${profile.name}`, async () => {
      closeNewTabMenu();
      await window.aiterm.createTab({ kind: "ssh", profileId: profile.id });
    });
    newTabMenu.appendChild(item);
  }

  const manage = makeMenuItem("Manage SSH profiles…", () => {
    closeNewTabMenu();
    openSettings("ssh");
  });
  newTabMenu.appendChild(makeDivider());
  newTabMenu.appendChild(manage);

  newTabMenu.hidden = false;
  setTimeout(() => {
    document.addEventListener("mousedown", onDocMouseDown, { once: true });
  }, 0);
}

function onDocMouseDown(event) {
  if (!newTabMenu.contains(event.target) && event.target !== newTabButton) {
    closeNewTabMenu();
  } else {
    setTimeout(() => document.addEventListener("mousedown", onDocMouseDown, { once: true }), 0);
  }
}

function closeNewTabMenu() {
  newTabMenu.hidden = true;
}

function makeMenuItem(label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "popover-item";
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  return btn;
}

function makeDivider() {
  const div = document.createElement("div");
  div.className = "popover-divider";
  return div;
}

// --------- Chat list ---------

window.aiterm.onChatsList(renderChatsList);

function renderChatsList(payload) {
  chatSummaries = payload?.chats || [];
  const newActive = payload?.activeId;

  if (newActive && newActive !== activeChatId) {
    activeChatId = newActive;
    void loadChatMessages(activeChatId);
  } else if (!activeChatId && chatSummaries.length > 0) {
    activeChatId = chatSummaries[0].id;
    void loadChatMessages(activeChatId);
  }

  chatsListEl.innerHTML = "";

  for (const chat of chatSummaries) {
    const entry = document.createElement("div");
    entry.className = "chat-item" + (chat.id === activeChatId ? " active" : "");

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "chat-item-title";
    titleBtn.textContent = chat.title;
    titleBtn.addEventListener("click", async () => {
      await window.aiterm.activateChat(chat.id);
      activeChatId = chat.id;
      await loadChatMessages(chat.id);
      renderChatsList({ chats: chatSummaries, activeId: chat.id });
    });
    entry.appendChild(titleBtn);

    const meta = document.createElement("div");
    meta.className = "chat-item-meta";
    const when = new Date(chat.updatedAt);
    meta.textContent = `${chat.messageCount} msg · ${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    entry.appendChild(meta);

    chatsListEl.appendChild(entry);
  }

  const activeSummary = chatSummaries.find((c) => c.id === activeChatId);
  chatTitleEl.textContent = activeSummary ? activeSummary.title : "Chat";
}

newChatButton.addEventListener("click", async () => {
  const created = await window.aiterm.createChat();
  activeChatId = created.summary.id;
  messagesEl.innerHTML = "";
  toolCallNodes.clear();
  const list = await window.aiterm.listChats();
  renderChatsList(list);
});

renameChatButton.addEventListener("click", async () => {
  if (!activeChatId) {
    return;
  }
  const current = chatSummaries.find((c) => c.id === activeChatId);
  startRenameChat(current ? current.title : "");
});

renameChatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeChatId) {
    stopRenameChat();
    return;
  }
  const next = renameChatInput.value.trim();
  if (!next) {
    renameChatInput.focus();
    return;
  }
  const list = await window.aiterm.renameChat(activeChatId, next);
  renderChatsList(list);
  stopRenameChat();
});

cancelRenameChat.addEventListener("click", stopRenameChat);

renameChatInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    stopRenameChat();
  }
});

deleteChatButton.addEventListener("click", async () => {
  if (!activeChatId) {
    return;
  }
  if (!window.confirm("Delete this chat?")) {
    return;
  }
  const list = await window.aiterm.deleteChat(activeChatId);
  activeChatId = list.activeId;
  messagesEl.innerHTML = "";
  toolCallNodes.clear();
  renderChatsList(list);
  if (activeChatId) {
    await loadChatMessages(activeChatId);
  }
});

async function loadChatMessages(chatId) {
  messagesEl.innerHTML = "";
  toolCallNodes.clear();
  currentAssistantNode = null;
  const result = await window.aiterm.activateChat(chatId);
  const messages = result?.messages || [];
  renderHistory(messages);
}

function renderHistory(messages) {
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (!message) continue;

    if (message.role === "user") {
      addMessageBubble("user", message.content);
      continue;
    }

    if (message.role === "assistant") {
      if (message.text && message.text.trim()) {
        addMessageBubble("assistant", message.text, { markdown: true });
      }

      if (Array.isArray(message.toolCalls) && message.toolCalls.length > 0) {
        const nextMessage = messages[i + 1];
        const resultsById = new Map();
        if (nextMessage && nextMessage.role === "tool_results" && Array.isArray(nextMessage.results)) {
          for (const r of nextMessage.results) {
            resultsById.set(r.toolCallId, r);
          }
        }

        for (const call of message.toolCalls) {
          const command = typeof call.arguments?.command === "string" ? call.arguments.command : "";
          const reason = typeof call.arguments?.reason === "string" ? call.arguments.reason : "";
          const card = addToolCard({ command, reason });
          const r = resultsById.get(call.id);
          if (r) {
            const parsed = parseStoredToolResult(r.content || "");
            renderToolResult(card, {
              exitCode: parsed.exitCode,
              output: parsed.output,
              timedOut: parsed.timedOut,
              durationMs: parsed.durationMs,
            });
          }
        }
      }
      continue;
    }

    if (message.role === "tool_results") {
      // handled inline with preceding assistant
      continue;
    }
  }

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function parseStoredToolResult(content) {
  const result = { exitCode: null, output: content, timedOut: false, durationMs: null };
  const lines = content.split(/\r?\n/);
  if (lines.length < 3 || !lines[0].startsWith("$ ")) {
    return result;
  }
  const metaLine = lines[1] || "";
  const exitMatch = metaLine.match(/exit_code=(\d+|unknown)(\s+\(timed out\))?\s+duration_ms=(\d+)/);
  if (exitMatch) {
    result.exitCode = exitMatch[1] === "unknown" ? null : Number(exitMatch[1]);
    result.timedOut = Boolean(exitMatch[2]);
    result.durationMs = Number(exitMatch[3]);
  }
  const sepIndex = content.indexOf("\n---\n");
  if (sepIndex >= 0) {
    result.output = content.slice(sepIndex + 5);
  }
  return result;
}

// --------- Agent streaming events ---------

window.aiterm.onAgentText(({ chatId, text }) => {
  if (chatId !== activeChatId) return;
  currentAssistantNode = addMessageBubble("assistant", text, { markdown: true });
});

window.aiterm.onAgentToolCall((payload) => {
  if (payload.chatId !== activeChatId) return;
  const card = addToolCard({ command: payload.command, reason: payload.reason });
  toolCallNodes.set(payload.id, card);
  currentAssistantNode = null;
});

window.aiterm.onAgentToolResult((payload) => {
  if (payload.chatId !== activeChatId) return;
  const card = toolCallNodes.get(payload.id);
  if (!card) return;

  if (payload.rejected) {
    renderToolResult(card, { rejected: true });
  } else {
    renderToolResult(card, payload);
  }
});

window.aiterm.onAgentNotice(({ chatId, text }) => {
  if (chatId && chatId !== activeChatId) return;
  addMessageBubble("system", text, { markdown: true });
});

window.aiterm.onAgentApprovalRequest((payload) => {
  if (payload.chatId && payload.chatId !== activeChatId) {
    addMessageBubble("system", `Approval needed in another chat for: \`${payload.command}\``, { markdown: true });
    return;
  }
  addApprovalCard(payload);
});

function addApprovalCard(payload) {
  const card = document.createElement("div");
  card.className = "message tool-card approval-card pending";
  const reasonHtml = payload.reason ? `<div class="tool-reason"></div>` : "";
  card.innerHTML = [
    `<div class="approval-header">Run this command?</div>`,
    reasonHtml,
    `<div class="tool-command"><span class="tool-prefix">$</span><code></code></div>`,
    `<div class="approval-actions">
       <button type="button" class="approval-allow">Run</button>
       <button type="button" class="approval-skip secondary-button">Skip</button>
     </div>`,
  ].join("");

  if (payload.reason) card.querySelector(".tool-reason").textContent = payload.reason;
  card.querySelector(".tool-command code").textContent = payload.command || "(empty command)";

  const respond = async (approved) => {
    const actions = card.querySelector(".approval-actions");
    if (actions) actions.remove();
    card.classList.remove("pending");
    card.classList.add(approved ? "success" : "rejected");
    const status = document.createElement("div");
    status.className = "tool-status";
    status.textContent = approved ? "Approved — running…" : "Skipped.";
    card.appendChild(status);
    await window.aiterm.respondAgentApproval({ id: payload.id, approved });
  };

  card.querySelector(".approval-allow").addEventListener("click", () => respond(true));
  card.querySelector(".approval-skip").addEventListener("click", () => respond(false));

  messagesEl.appendChild(card);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return card;
}

// --------- Settings dialog ---------

settingsButton.addEventListener("click", () => openSettings());
window.aiterm.onOpenSettings(() => openSettings());
closeSettings.addEventListener("click", () => settingsDialog.close());
cancelSettings.addEventListener("click", () => settingsDialog.close());

async function openSettings(pane) {
  const settings = await window.aiterm.getSettings();
  providerSelect.value = settings.provider;
  modelInput.value = settings.model;
  approvalSelect.value = settings.approvalMode;
  openaiKeyInput.value = settings.openaiApiKey || "";
  anthropicKeyInput.value = settings.anthropicApiKey || "";
  terminalFontFamily.value = terminalFontSettings.fontFamily;
  terminalFontSize.value = String(terminalFontSettings.fontSize);
  terminalLineHeight.value = String(terminalFontSettings.lineHeight);
  terminalLineWrap.checked = terminalFontSettings.lineWrap;
  terminalUnwrapCols.value = String(terminalFontSettings.unwrapCols);
  await refreshSshProfilesUI();
  hideSshEditor();
  settingsDialog.showModal();
  if (pane) {
    activateSettingsPane(pane);
  }
}

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const saved = await window.aiterm.saveSettings({
    defaultProvider: providerSelect.value,
    defaultModel: modelInput.value,
    approvalMode: approvalSelect.value,
    openaiApiKey: openaiKeyInput.value,
    anthropicApiKey: anthropicKeyInput.value,
  });
  applyStatus(saved);
  applyTerminalFontSettings({
    fontFamily: terminalFontFamily.value,
    fontSize: Number(terminalFontSize.value),
    lineHeight: Number(terminalLineHeight.value),
    lineWrap: Boolean(terminalLineWrap.checked),
    unwrapCols: Number(terminalUnwrapCols.value),
  });
  settingsDialog.close();
});

for (const tab of settingsTabs) {
  tab.addEventListener("click", () => activateSettingsPane(tab.dataset.settingsPane));
}

function activateSettingsPane(id) {
  for (const tab of settingsTabs) {
    tab.classList.toggle("active", tab.dataset.settingsPane === id);
  }
  for (const pane of settingsPanes) {
    pane.classList.toggle("active", pane.dataset.settingsPane === id);
  }
}

// --------- SSH profiles UI ---------

sshNewButton.addEventListener("click", () => showSshEditor(null));
sshCancelButton.addEventListener("click", hideSshEditor);
sshSaveButton.addEventListener("click", async () => {
  const payload = {
    id: sshFields.id.value || undefined,
    name: sshFields.name.value.trim(),
    host: sshFields.host.value.trim(),
    user: sshFields.user.value.trim() || undefined,
    port: sshFields.port.value ? Number(sshFields.port.value) : undefined,
    identityFile: sshFields.identity.value.trim() || undefined,
    password: sshFields.password.value || undefined,
    extraArgs: sshFields.extraArgs.value.trim()
      ? sshFields.extraArgs.value.trim().split(/\s+/)
      : undefined,
    startupCommand: sshFields.startup.value.trim() || undefined,
  };

  if (!payload.name || !payload.host) {
    window.alert("Name and Host are required.");
    return;
  }

  try {
    sshProfiles = await window.aiterm.saveSshProfile(payload);
    await refreshSshProfilesUI();
    hideSshEditor();
  } catch (error) {
    window.alert(error instanceof Error ? error.message : String(error));
  }
});

async function refreshSshProfilesUI() {
  sshProfiles = (await window.aiterm.listSshProfiles()) || [];
  sshListEl.innerHTML = "";
  for (const profile of sshProfiles) {
    const row = document.createElement("div");
    row.className = "ssh-item";

    const info = document.createElement("div");
    info.className = "ssh-item-info";
    const title = document.createElement("strong");
    title.textContent = profile.name;
    info.appendChild(title);
    const detail = document.createElement("span");
    const host = profile.user ? `${profile.user}@${profile.host}` : profile.host;
    detail.textContent = `${host}${profile.port ? `:${profile.port}` : ""}`;
    info.appendChild(detail);
    row.appendChild(info);

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "secondary-button";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => showSshEditor(profile));
    row.appendChild(editBtn);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "secondary-button";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", async () => {
      if (!window.confirm(`Delete SSH profile "${profile.name}"?`)) return;
      sshProfiles = await window.aiterm.deleteSshProfile(profile.id);
      await refreshSshProfilesUI();
    });
    row.appendChild(deleteBtn);

    sshListEl.appendChild(row);
  }
}

function showSshEditor(profile) {
  sshEditor.hidden = false;
  sshFields.id.value = profile?.id || "";
  sshFields.name.value = profile?.name || "";
  sshFields.host.value = profile?.host || "";
  sshFields.user.value = profile?.user || "";
  sshFields.port.value = profile?.port ? String(profile.port) : "";
  sshFields.identity.value = profile?.identityFile || "";
  sshFields.password.value = profile?.password || "";
  sshFields.extraArgs.value = Array.isArray(profile?.extraArgs) ? profile.extraArgs.join(" ") : "";
  sshFields.startup.value = profile?.startupCommand || "";
}

function hideSshEditor() {
  sshEditor.hidden = true;
}

// --------- Status bar + key indicator ---------

window.aiterm.onStatus((status) => {
  applyStatus(status);
  if (!welcomeAdded) {
    welcomeAdded = true;
    const hasSelectedKey = status.provider === "openai" ? status.hasOpenAIKey : status.hasAnthropicKey;
    addMessageBubble(
      "system",
      hasSelectedKey
        ? "Ask anything. The agent runs commands in the active terminal tab and iterates on their output."
        : "No API key detected. Add one in Settings. Until then the chat runs in mock mode.",
      { markdown: true },
    );
  }
});

function applyStatus(status) {
  modelLabel.textContent = `${status.provider} · ${status.model} · ${status.approvalMode}`;
  const hasSelectedKey = status.provider === "openai" ? status.hasOpenAIKey : status.hasAnthropicKey;
  keyStatus.textContent = hasSelectedKey ? "real model connected" : "mock mode";
}

// --------- Chat form ---------

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = promptInput.value.trim();
  if (!message) return;

  promptInput.value = "";
  addMessageBubble("user", message);
  const pending = addMessageBubble("system", "Thinking…");
  form.querySelector("button[type=submit]").disabled = true;

  try {
    const response = await window.aiterm.askChat(message);
    pending.remove();

    if (response.provider === "system" && response.text) {
      addMessageBubble("system", response.text);
      return;
    }

    if (!currentAssistantNode && response.text) {
      addMessageBubble("assistant", response.text, { markdown: true });
    }
  } catch (error) {
    pending.remove();
    addMessageBubble("system", error instanceof Error ? error.message : String(error));
  } finally {
    form.querySelector("button[type=submit]").disabled = false;
    promptInput.focus();
    currentAssistantNode = null;
  }
});

promptInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  form.requestSubmit();
});

// --------- Message rendering ---------

function addMessageBubble(role, text, options = {}) {
  const node = document.createElement("div");
  node.className = `message ${role}${options.markdown ? " markdown" : ""}`;

  if (options.markdown) {
    node.innerHTML = renderMarkdown(text);
  } else {
    node.textContent = text;
  }

  messagesEl.appendChild(node);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return node;
}

function addToolCard({ command, reason }) {
  const card = document.createElement("div");
  card.className = "message tool-card pending";
  card.innerHTML = [
    reason ? `<div class="tool-reason"></div>` : "",
    `<div class="tool-command"><span class="tool-prefix">$</span><code></code></div>`,
    `<div class="tool-result"><span class="tool-spinner">running…</span></div>`,
  ].join("");

  if (reason) {
    card.querySelector(".tool-reason").textContent = reason;
  }
  card.querySelector(".tool-command code").textContent = command || "(empty command)";

  messagesEl.appendChild(card);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return card;
}

function renderToolResult(node, result) {
  node.classList.remove("pending");
  const resultNode = node.querySelector(".tool-result");
  resultNode.innerHTML = "";

  if (result.rejected) {
    node.classList.add("rejected");
    const label = document.createElement("div");
    label.className = "tool-status";
    label.textContent = "Command not approved.";
    resultNode.appendChild(label);
    return;
  }

  const status = document.createElement("div");
  status.className = "tool-status";
  const parts = [];
  parts.push(`exit ${result.exitCode ?? "?"}`);
  if (result.timedOut) parts.push("timed out");
  if (typeof result.durationMs === "number" && Number.isFinite(result.durationMs)) {
    parts.push(`${(result.durationMs / 1000).toFixed(2)}s`);
  }
  status.textContent = parts.join(" · ");
  resultNode.appendChild(status);

  if (result.output) {
    const pre = document.createElement("pre");
    pre.className = "tool-output";
    pre.textContent = truncateForDisplay(result.output, 6000);
    resultNode.appendChild(pre);
  }

  if (result.exitCode && result.exitCode !== 0) {
    node.classList.add("error");
  } else {
    node.classList.add("success");
  }

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function truncateForDisplay(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n…[truncated ${text.length - maxChars} chars]`;
}

function renderMarkdown(text) {
  if (!window.marked || !window.DOMPurify) {
    return escapeHtml(text).replace(/\n/g, "<br>");
  }
  window.marked.setOptions({ breaks: true, gfm: true });
  return window.DOMPurify.sanitize(window.marked.parse(text));
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// --------- Font settings ---------

function applyTerminalFontSettings(next) {
  terminalFontSettings.fontFamily = next.fontFamily || terminalFontSettings.fontFamily;
  terminalFontSettings.fontSize = clampNumber(next.fontSize, 10, 28, terminalFontSettings.fontSize);
  terminalFontSettings.lineHeight = clampNumber(next.lineHeight, 1, 2, terminalFontSettings.lineHeight);
  terminalFontSettings.lineWrap = Boolean(next.lineWrap);
  terminalFontSettings.unwrapCols = clampNumber(next.unwrapCols, 80, 1000, terminalFontSettings.unwrapCols);

  for (const entry of tabEntries.values()) {
    entry.terminal.options.fontFamily = terminalFontSettings.fontFamily;
    entry.terminal.options.fontSize = terminalFontSettings.fontSize;
    entry.terminal.options.lineHeight = terminalFontSettings.lineHeight;
  }

  localStorage.setItem("aiterm.terminalFontFamily", terminalFontSettings.fontFamily);
  localStorage.setItem("aiterm.terminalFontSize", String(terminalFontSettings.fontSize));
  localStorage.setItem("aiterm.terminalLineHeight", String(terminalFontSettings.lineHeight));
  localStorage.setItem("aiterm.terminalLineWrap", terminalFontSettings.lineWrap ? "true" : "false");
  localStorage.setItem("aiterm.terminalUnwrapCols", String(terminalFontSettings.unwrapCols));

  applyWrapModeAll();
}

function clampNumber(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

// --------- Resizable panel dividers ---------

function attachDividerDrag(divider, side) {
  divider.addEventListener("mousedown", (event) => {
    event.preventDefault();
    divider.classList.add("dragging");
    const startX = event.clientX;
    const startChats = Number(getComputedStyle(document.documentElement).getPropertyValue("--chats-width").replace("px", "")) || persistedChatsWidth;
    const startChat = Number(getComputedStyle(document.documentElement).getPropertyValue("--chat-width").replace("px", "")) || persistedChatWidth;

    const onMove = (e) => {
      const delta = e.clientX - startX;
      if (side === "left") {
        const next = clampNumber(startChats + delta, 160, 500, startChats);
        document.documentElement.style.setProperty("--chats-width", `${next}px`);
      } else {
        const next = clampNumber(startChat - delta, 280, 720, startChat);
        document.documentElement.style.setProperty("--chat-width", `${next}px`);
      }
      applyWrapModeAll();
    };

    const onUp = () => {
      divider.classList.remove("dragging");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);

      const chatsPx = Math.round(Number(getComputedStyle(document.documentElement).getPropertyValue("--chats-width").replace("px", "")));
      const chatPx = Math.round(Number(getComputedStyle(document.documentElement).getPropertyValue("--chat-width").replace("px", "")));
      if (Number.isFinite(chatsPx)) localStorage.setItem("aiterm.chatsWidth", String(chatsPx));
      if (Number.isFinite(chatPx)) localStorage.setItem("aiterm.chatWidth", String(chatPx));
      applyWrapModeAll();
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });
}

attachDividerDrag(dividerLeft, "left");
attachDividerDrag(dividerRight, "right");

// --------- Sidebar toggle ---------

collapseSidebarButton.addEventListener("click", () => setSidebarCollapsed(true));
showSidebarButton.addEventListener("click", () => setSidebarCollapsed(false));
floatingShowSidebarButton.addEventListener("click", () => setSidebarCollapsed(false));

function setSidebarCollapsed(collapsed) {
  if (collapsed) {
    appShell.dataset.sidebarCollapsed = "true";
    showSidebarButton.hidden = false;
    floatingShowSidebarButton.hidden = false;
  } else {
    delete appShell.dataset.sidebarCollapsed;
    showSidebarButton.hidden = true;
    floatingShowSidebarButton.hidden = true;
  }
  localStorage.setItem("aiterm.sidebarCollapsed", collapsed ? "true" : "false");
  applyWrapModeAll();
}

function startRenameChat(currentTitle) {
  chatTitleEl.hidden = true;
  renameChatButton.hidden = true;
  renameChatForm.hidden = false;
  renameChatInput.value = currentTitle || "";
  renameChatInput.focus();
  renameChatInput.select();
}

function stopRenameChat() {
  renameChatForm.hidden = true;
  chatTitleEl.hidden = false;
  renameChatButton.hidden = false;
}

// --------- SSH identity file browse ---------

if (sshBrowseIdentity) {
  sshBrowseIdentity.addEventListener("click", async () => {
    const picked = await window.aiterm.pickIdentityFile();
    if (picked && typeof picked === "string") {
      sshFields.identity.value = picked;
    }
  });
}

// --------- SSH save-profile suggestion banner ---------

if (sshSuggestionSave) {
  sshSuggestionSave.addEventListener("click", async () => {
    if (!pendingSshSuggestion) {
      hideSshSuggestion();
      return;
    }
    await openSettings("ssh");
    showSshEditor({
      id: "",
      name: pendingSshSuggestion.suggestedName || pendingSshSuggestion.host,
      host: pendingSshSuggestion.host,
      user: pendingSshSuggestion.user,
      port: pendingSshSuggestion.port,
      identityFile: pendingSshSuggestion.identityFile,
      extraArgs: pendingSshSuggestion.extraArgs,
      startupCommand: undefined,
    });
    hideSshSuggestion();
  });
}

if (sshSuggestionDismiss) {
  sshSuggestionDismiss.addEventListener("click", hideSshSuggestion);
}

function hideSshSuggestion() {
  pendingSshSuggestion = null;
  sshSuggestionBanner.hidden = true;
}

if (window.aiterm.onSshSuggestion) {
  window.aiterm.onSshSuggestion((payload) => {
    pendingSshSuggestion = payload;
    const parts = [];
    if (payload.user) parts.push(`${payload.user}@${payload.host}`);
    else parts.push(payload.host);
    if (payload.port) parts.push(`port ${payload.port}`);
    if (payload.identityFile) parts.push(`key ${payload.identityFile}`);
    sshSuggestionText.textContent = `Save this SSH connection to your profiles? (${parts.join(" · ")})`;
    sshSuggestionBanner.hidden = false;
  });
}

// --------- Initial load ---------

(async function initialLoad() {
  let tabsPayload = await window.aiterm.listTabs();
  if (!tabsPayload?.tabs?.length) {
    await window.aiterm.createTab({ kind: "local" });
    tabsPayload = await window.aiterm.listTabs();
  }
  renderTabs(tabsPayload);

  const chatsPayload = await window.aiterm.listChats();
  renderChatsList(chatsPayload);
  if (chatsPayload?.activeId) {
    await loadChatMessages(chatsPayload.activeId);
  }
})();
