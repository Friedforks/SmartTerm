import { contextBridge, ipcRenderer } from "electron";

type Listener<T> = (value: T) => void;

function subscribe<T>(channel: string, callback: Listener<T>): () => void {
  const listener = (_event: Electron.IpcRendererEvent, value: T): void => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.off(channel, listener);
}

contextBridge.exposeInMainWorld("aiterm", {
  // Tabs
  listTabs(): Promise<unknown> {
    return ipcRenderer.invoke("tabs:list");
  },
  createTab(kind: { kind: "local" } | { kind: "ssh"; profileId: string }): Promise<unknown> {
    return ipcRenderer.invoke("tabs:create", kind);
  },
  closeTab(tabId: string): Promise<unknown> {
    return ipcRenderer.invoke("tabs:close", tabId);
  },
  activateTab(tabId: string): Promise<unknown> {
    return ipcRenderer.invoke("tabs:activate", tabId);
  },
  onTabsList(callback: Listener<unknown>): () => void {
    return subscribe("tabs:list", callback);
  },

  // Terminal I/O
  writeTerminal(tabId: string, data: string): void {
    ipcRenderer.send("terminal:write", { tabId, data });
  },
  resizeTerminal(tabId: string, cols: number, rows: number): void {
    ipcRenderer.send("terminal:resize", { tabId, cols, rows });
  },
  terminalReady(tabId: string): void {
    ipcRenderer.send("terminal:ready", { tabId });
  },
  onTerminalData(callback: Listener<{ tabId: string; data: string }>): () => void {
    return subscribe("terminal:data", callback);
  },
  onTerminalExit(callback: Listener<{ tabId: string; exitCode: number | null; signal?: number }>): () => void {
    return subscribe("terminal:exit", callback);
  },

  // Chats
  listChats(): Promise<unknown> {
    return ipcRenderer.invoke("chats:list");
  },
  createChat(title?: string): Promise<unknown> {
    return ipcRenderer.invoke("chats:create", title);
  },
  activateChat(chatId: string): Promise<unknown> {
    return ipcRenderer.invoke("chats:activate", chatId);
  },
  renameChat(id: string, title: string): Promise<unknown> {
    return ipcRenderer.invoke("chats:rename", { id, title });
  },
  deleteChat(chatId: string): Promise<unknown> {
    return ipcRenderer.invoke("chats:delete", chatId);
  },
  onChatsList(callback: Listener<unknown>): () => void {
    return subscribe("chats:list", callback);
  },
  onChatMessages(callback: Listener<{ chatId: string; messages: unknown[] }>): () => void {
    return subscribe("chats:messages", callback);
  },

  // Agent events
  onAgentText(callback: Listener<{ chatId: string; text: string }>): () => void {
    return subscribe("agent:text", callback);
  },
  onAgentToolCall(callback: Listener<{ chatId: string; id: string; command: string; reason: string }>): () => void {
    return subscribe("agent:tool_call", callback);
  },
  onAgentToolResult(callback: Listener<unknown>): () => void {
    return subscribe("agent:tool_result", callback);
  },
  onAgentNotice(callback: Listener<{ chatId: string; text: string }>): () => void {
    return subscribe("agent:notice", callback);
  },
  onAgentApprovalRequest(callback: Listener<{ chatId: string | null; id: string; command: string; reason: string }>): () => void {
    return subscribe("agent:approval_request", callback);
  },
  respondAgentApproval(payload: { id: string; approved: boolean }): Promise<unknown> {
    return ipcRenderer.invoke("agent:approval_response", payload);
  },
  askChat(message: string): Promise<{ provider: string; text: string }> {
    return ipcRenderer.invoke("chat:ask", message) as Promise<{ provider: string; text: string }>;
  },

  // SSH profiles
  listSshProfiles(): Promise<unknown> {
    return ipcRenderer.invoke("ssh:list");
  },
  saveSshProfile(profile: unknown): Promise<unknown> {
    return ipcRenderer.invoke("ssh:save", profile);
  },
  deleteSshProfile(id: string): Promise<unknown> {
    return ipcRenderer.invoke("ssh:delete", id);
  },
  pickIdentityFile(): Promise<string | null> {
    return ipcRenderer.invoke("ssh:pick-identity") as Promise<string | null>;
  },
  onSshSuggestion(callback: Listener<{
    host: string;
    user?: string;
    port?: number;
    identityFile?: string;
    extraArgs?: string[];
    suggestedName?: string;
  }>): () => void {
    return subscribe("ssh:suggest-save", callback);
  },

  // Status / settings
  onStatus(callback: Listener<unknown>): () => void {
    return subscribe("app:status", callback);
  },
  onOpenSettings(callback: () => void): () => void {
    return subscribe("settings:open", () => callback());
  },
  getSettings(): Promise<unknown> {
    return ipcRenderer.invoke("settings:get");
  },
  saveSettings(settings: unknown): Promise<unknown> {
    return ipcRenderer.invoke("settings:save", settings);
  },
});
