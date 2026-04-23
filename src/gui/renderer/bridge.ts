// Type-safe wrapper around the window.aiterm IPC bridge exposed by preload.cts.
// Mirrors the API shape in src/gui/preload.cts.

export type TabKind = "local" | "ssh";

export interface TabSummary {
  id: string;
  title: string;
  kind: TabKind;
  closed: boolean;
  sshProfileId?: string;
}

export interface TabsListPayload {
  tabs: TabSummary[];
  activeId: string | null;
}

export interface TerminalDataEvent {
  tabId: string;
  data: string;
}

export interface TerminalExitEvent {
  tabId: string;
  exitCode: number | null;
  signal?: number;
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
  messageCount: number;
}

export interface ChatsListPayload {
  chats: ChatSummary[];
  activeId: string | null;
}

export interface StoredMessage {
  role: "user" | "assistant" | "tool_results" | "system";
  content?: string;
  text?: string;
  toolCalls?: Array<{
    id: string;
    arguments?: {
      command?: string;
      reason?: string;
    };
  }>;
  results?: Array<{
    toolCallId: string;
    content?: string;
  }>;
}

export interface ChatActivatePayload {
  messages: StoredMessage[];
  activeId: string | null;
}

export interface AgentTextEvent {
  chatId: string;
  text: string;
}

export interface AgentToolCallEvent {
  chatId: string;
  id: string;
  command: string;
  reason: string;
}

export interface AgentToolResultEvent {
  chatId: string;
  id: string;
  exitCode?: number | null;
  output?: string;
  timedOut?: boolean;
  durationMs?: number;
  rejected?: boolean;
}

export interface AgentNoticeEvent {
  chatId: string | null;
  text: string;
}

export interface AgentApprovalRequestEvent {
  chatId: string | null;
  id: string;
  command: string;
  reason: string;
}

export interface AppStatusEvent {
  provider: "openai" | "anthropic";
  model: string;
  approvalMode: "ask" | "balanced" | "full-auto" | "locked";
  hasOpenAIKey: boolean;
  hasAnthropicKey: boolean;
}

export interface SettingsPayload {
  provider: "openai" | "anthropic";
  model: string;
  approvalMode: AppStatusEvent["approvalMode"];
  openaiApiKey?: string;
  anthropicApiKey?: string;
  hasOpenAIKey: boolean;
  hasAnthropicKey: boolean;
}

export interface SettingsSavePayload {
  defaultProvider: "openai" | "anthropic";
  defaultModel: string;
  approvalMode: AppStatusEvent["approvalMode"];
  openaiApiKey?: string;
  anthropicApiKey?: string;
}

export interface SshProfile {
  id: string;
  name: string;
  host: string;
  user?: string;
  port?: number;
  identityFile?: string;
  password?: string;
  extraArgs?: string[];
  startupCommand?: string;
}

export interface SshSuggestionPayload {
  host: string;
  user?: string;
  port?: number;
  identityFile?: string;
  extraArgs?: string[];
  suggestedName?: string;
}

export interface AiTermBridge {
  listTabs(): Promise<TabsListPayload>;
  createTab(kind: { kind: "local" } | { kind: "ssh"; profileId: string }): Promise<TabSummary>;
  closeTab(tabId: string): Promise<TabsListPayload>;
  activateTab(tabId: string): Promise<TabsListPayload>;
  onTabsList(cb: (p: TabsListPayload) => void): () => void;

  writeTerminal(tabId: string, data: string): void;
  resizeTerminal(tabId: string, cols: number, rows: number): void;
  terminalReady(tabId: string): void;
  onTerminalData(cb: (e: TerminalDataEvent) => void): () => void;
  onTerminalExit(cb: (e: TerminalExitEvent) => void): () => void;

  listChats(): Promise<ChatsListPayload>;
  createChat(title?: string): Promise<{ summary: ChatSummary; activeId: string }>;
  activateChat(chatId: string): Promise<ChatActivatePayload>;
  renameChat(id: string, title: string): Promise<ChatsListPayload>;
  deleteChat(chatId: string): Promise<ChatsListPayload & { activeId: string | null }>;
  onChatsList(cb: (p: ChatsListPayload) => void): () => void;

  onAgentText(cb: (e: AgentTextEvent) => void): () => void;
  onAgentToolCall(cb: (e: AgentToolCallEvent) => void): () => void;
  onAgentToolResult(cb: (e: AgentToolResultEvent) => void): () => void;
  onAgentNotice(cb: (e: AgentNoticeEvent) => void): () => void;
  onAgentApprovalRequest(cb: (e: AgentApprovalRequestEvent) => void): () => void;
  respondAgentApproval(payload: { id: string; approved: boolean }): Promise<unknown>;
  askChat(message: string): Promise<{ provider: string; text: string }>;

  listSshProfiles(): Promise<SshProfile[]>;
  saveSshProfile(profile: unknown): Promise<SshProfile[]>;
  deleteSshProfile(id: string): Promise<SshProfile[]>;
  pickIdentityFile(): Promise<string | null>;
  onSshSuggestion(cb: (p: SshSuggestionPayload) => void): () => void;

  onStatus(cb: (s: AppStatusEvent) => void): () => void;
  onOpenSettings(cb: () => void): () => void;
  getSettings(): Promise<SettingsPayload>;
  saveSettings(payload: SettingsSavePayload): Promise<AppStatusEvent>;
}

declare global {
  interface Window {
    aiterm: AiTermBridge;
  }
}

export const aiterm: AiTermBridge = window.aiterm;
