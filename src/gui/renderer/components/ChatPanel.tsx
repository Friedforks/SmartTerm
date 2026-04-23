// Right column: chat history + input form. Owns the rendered message stream
// for the *active* chat; message state is rebuilt on every activation.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Caption1,
  Input,
  Textarea,
  Title3,
  Tooltip,
  tokens,
  mergeClasses,
} from "@fluentui/react-components";
import {
  Delete24Regular,
  Rename24Regular,
  Send24Filled,
  Checkmark24Regular,
  Dismiss24Regular,
  PanelRightContract24Regular,
} from "@fluentui/react-icons";
import type {
  AgentApprovalRequestEvent,
  AgentNoticeEvent,
  AgentTextEvent,
  AgentToolCallEvent,
  AgentToolResultEvent,
  AppStatusEvent,
  ChatSummary,
  StoredMessage,
} from "../bridge";
import { aiterm } from "../bridge";
import { MessageBubble } from "./MessageBubble";
import { ToolCard, type ToolCardState } from "./ToolCard";
import { ApprovalCard } from "./ApprovalCard";

type TranscriptEntry =
  | { kind: "message"; id: string; role: "user" | "assistant" | "system"; text: string; markdown: boolean }
  | { kind: "tool"; id: string; state: ToolCardState }
  | { kind: "approval"; id: string; request: AgentApprovalRequestEvent };

interface Props {
  activeChat: ChatSummary | null;
  status: AppStatusEvent | null;
  onCollapse: () => void;
  onChatsRefresh: () => void;
}

export function ChatPanel({ activeChat, status, onCollapse, onChatsRefresh }: Props) {
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const messagesRef = useRef<HTMLDivElement | null>(null);
  const promptRef = useRef<HTMLTextAreaElement | null>(null);

  const activeChatId = activeChat?.id ?? null;

  // Whenever the active chat changes, rebuild its transcript from persisted
  // storage via chats:activate.
  useEffect(() => {
    if (!activeChatId) {
      setEntries([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { messages } = await aiterm.activateChat(activeChatId);
      if (cancelled) return;
      setEntries(buildEntriesFromHistory(messages));
    })();
    return () => { cancelled = true; };
  }, [activeChatId]);

  // Auto-scroll on any new entry.
  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [entries]);

  // Subscribe to all agent streams once.
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    unsubs.push(aiterm.onAgentText((event: AgentTextEvent) => {
      if (event.chatId !== activeChatId) return;
      if (!event.text.trim()) return;
      setEntries((prev) => [...prev, {
        kind: "message",
        id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        text: event.text,
        markdown: true,
      }]);
    }));

    unsubs.push(aiterm.onAgentToolCall((event: AgentToolCallEvent) => {
      if (event.chatId !== activeChatId) return;
      setEntries((prev) => [...prev, {
        kind: "tool",
        id: event.id,
        state: {
          command: event.command,
          reason: event.reason,
          status: "pending",
        },
      }]);
    }));

    unsubs.push(aiterm.onAgentToolResult((event: AgentToolResultEvent) => {
      if (event.chatId !== activeChatId) return;
      setEntries((prev) => prev.map((entry) => {
        if (entry.kind !== "tool" || entry.id !== event.id) return entry;
        if (event.rejected) {
          return { ...entry, state: { ...entry.state, status: "rejected" } };
        }
        const status: ToolCardState["status"] =
          event.exitCode === 0 || event.exitCode == null ? "success" : "error";
        return {
          ...entry,
          state: {
            ...entry.state,
            status,
            exitCode: event.exitCode ?? null,
            timedOut: event.timedOut ?? false,
            durationMs: event.durationMs ?? null,
            output: event.output,
          },
        };
      }));
    }));

    unsubs.push(aiterm.onAgentNotice((event: AgentNoticeEvent) => {
      if (event.chatId && event.chatId !== activeChatId) return;
      setEntries((prev) => [...prev, {
        kind: "message",
        id: `system-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "system",
        text: event.text,
        markdown: true,
      }]);
    }));

    unsubs.push(aiterm.onAgentApprovalRequest((event: AgentApprovalRequestEvent) => {
      if (event.chatId && event.chatId !== activeChatId) {
        setEntries((prev) => [...prev, {
          kind: "message",
          id: `approval-notice-${event.id}`,
          role: "system",
          text: `Approval needed in another chat for: \`${event.command}\``,
          markdown: true,
        }]);
        return;
      }
      setEntries((prev) => [...prev, { kind: "approval", id: event.id, request: event }]);
    }));

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [activeChatId]);

  const submit = useCallback(async () => {
    const text = prompt.trim();
    if (!text || busy) return;
    setPrompt("");
    setBusy(true);

    setEntries((prev) => [...prev, {
      kind: "message",
      id: `user-${Date.now()}`,
      role: "user",
      text,
      markdown: false,
    }]);

    const pendingId = `pending-${Date.now()}`;
    setEntries((prev) => [...prev, {
      kind: "message",
      id: pendingId,
      role: "system",
      text: "Thinking…",
      markdown: false,
    }]);

    try {
      const response = await aiterm.askChat(text);
      setEntries((prev) => prev.filter((e) => e.id !== pendingId));
      if (response.provider === "system" && response.text) {
        setEntries((prev) => [...prev, {
          kind: "message",
          id: `system-${Date.now()}`,
          role: "system",
          text: response.text,
          markdown: false,
        }]);
      }
      onChatsRefresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setEntries((prev) => prev.filter((e) => e.id !== pendingId));
      setEntries((prev) => [...prev, {
        kind: "message",
        id: `error-${Date.now()}`,
        role: "system",
        text: message,
        markdown: false,
      }]);
    } finally {
      setBusy(false);
      promptRef.current?.focus();
    }
  }, [prompt, busy, onChatsRefresh]);

  const handlePromptKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  };

  const keyText = useMemo(() => {
    if (!status) return "checking keys…";
    const hasKey = status.provider === "openai" ? status.hasOpenAIKey : status.hasAnthropicKey;
    return hasKey ? "real model connected" : "mock mode";
  }, [status]);
  const providerModelText = useMemo(() => {
    if (!status) return "model loading…";
    const provider = status.provider === "openai" ? "OpenAI" : "Anthropic";
    return `${provider} · ${status.model}`;
  }, [status]);

  return (
    <aside
      className="chat-region"
      style={{
        display: "grid",
        gridTemplateRows: "auto minmax(0, 1fr) auto auto",
        width: "100%",
        height: "100%",
        minHeight: 0,
        minWidth: 0,
        overflow: "hidden",
        background: tokens.colorNeutralBackground2,
        borderLeft: `1px solid ${tokens.colorNeutralStroke2}`,
      }}
    >
      <header
        className="chat-header"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 12px",
          borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
          flexWrap: "wrap",
          rowGap: 6,
          flexShrink: 0,
        }}
      >
        <div className="chat-title-group" style={{ flex: "1 1 auto", minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}>
          {isRenaming ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (!activeChatId) return;
                const next = renameValue.trim();
                if (!next) return;
                await aiterm.renameChat(activeChatId, next);
                setIsRenaming(false);
                onChatsRefresh();
              }}
              style={{ display: "flex", gap: 6, alignItems: "center", flex: 1 }}
            >
              <Input
                size="small"
                value={renameValue}
                onChange={(_, data) => setRenameValue(data.value)}
                autoFocus
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setIsRenaming(false);
                  }
                }}
              />
              <Button appearance="primary" size="small" icon={<Checkmark24Regular />} type="submit" aria-label="Save" />
              <Button
                appearance="subtle"
                size="small"
                icon={<Dismiss24Regular />}
                type="button"
                onClick={() => setIsRenaming(false)}
                aria-label="Cancel"
              />
            </form>
          ) : (
            <>
              <Title3
                as="h2"
                style={{
                  margin: 0,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  flex: "1 1 auto",
                  minWidth: 0,
                }}
              >
                {activeChat?.title ?? "Chat"}
              </Title3>
              <Tooltip content="Rename" relationship="label">
                <Button
                  appearance="subtle"
                  size="small"
                  icon={<Rename24Regular />}
                  onClick={() => {
                    setRenameValue(activeChat?.title ?? "");
                    setIsRenaming(true);
                  }}
                  disabled={!activeChat}
                  aria-label="Rename chat"
                />
              </Tooltip>
            </>
          )}
        </div>
        <div className="chat-actions" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Tooltip content={status ? `Current model: ${providerModelText}. Approval mode: ${status.approvalMode}. Connection: ${keyText}.` : "Loading model status"} relationship="label">
            <div
              className="chat-model-status"
              aria-label={status ? `Current model ${providerModelText}, ${status.approvalMode}, ${keyText}` : "Loading model status"}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                minWidth: 0,
                maxWidth: 260,
                padding: "3px 8px",
                borderRadius: 6,
                border: `1px solid ${tokens.colorNeutralStroke2}`,
                background: tokens.colorNeutralBackground3,
              }}
            >
              <Caption1
                style={{
                  color: tokens.colorNeutralForeground2,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  fontWeight: 600,
                }}
              >
                {providerModelText}
              </Caption1>
              <Caption1
                style={{
                  color: status && keyText === "mock mode" ? tokens.colorPaletteYellowForeground1 : tokens.colorNeutralForeground3,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {status ? `${status.approvalMode} · ${keyText}` : ""}
              </Caption1>
            </div>
          </Tooltip>
          <Tooltip content="Delete chat" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<Delete24Regular />}
              onClick={async () => {
                if (!activeChatId) return;
                if (!window.confirm("Delete this chat?")) return;
                await aiterm.deleteChat(activeChatId);
                onChatsRefresh();
              }}
              disabled={!activeChatId}
              aria-label="Delete chat"
            />
          </Tooltip>
          <Tooltip content="Hide chat" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<PanelRightContract24Regular />}
              onClick={onCollapse}
              aria-label="Hide chat"
            />
          </Tooltip>
        </div>
      </header>

      <div
        ref={messagesRef}
        className="messages"
        style={{
          flex: "1 1 auto",
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          padding: 12,
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          background: tokens.colorNeutralBackground1,
        }}
      >
        {entries.map((entry) => {
          if (entry.kind === "message") {
            return (
              <MessageBubble
                key={entry.id}
                role={entry.role}
                text={entry.text}
                markdown={entry.markdown}
              />
            );
          }
          if (entry.kind === "tool") {
            return <ToolCard key={entry.id} state={entry.state} />;
          }
          return (
            <ApprovalCard
              key={entry.id}
              request={entry.request}
              onResolved={() => { /* state is updated via tool_result event */ }}
            />
          );
        })}
      </div>

      <div
        className="chat-input-status"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "6px 12px 0",
          minWidth: 0,
          flexShrink: 0,
          overflow: "hidden",
          background: tokens.colorNeutralBackground2,
          color: tokens.colorNeutralForeground3,
          borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
        }}
      >
        <Caption1
          style={{
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          Model: {providerModelText}
        </Caption1>
        <Caption1 style={{ whiteSpace: "nowrap" }}>
          {status ? `${status.approvalMode} · ${keyText}` : ""}
        </Caption1>
      </div>

      <form
        className={mergeClasses("chat-form")}
        onSubmit={(event) => { event.preventDefault(); void submit(); }}
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: 8,
          padding: 12,
          minWidth: 0,
          flexShrink: 0,
          overflow: "hidden",
          background: tokens.colorNeutralBackground2,
        }}
      >
        <Textarea
          ref={promptRef}
          className="chat-textarea"
          rows={3}
          value={prompt}
          onChange={(_, data) => setPrompt(data.value)}
          onKeyDown={handlePromptKeyDown}
          placeholder="Ask about the terminal, an error, or what to do next"
          style={{
            flex: "1 1 auto",
            minWidth: 0,
            minHeight: 68,
            maxHeight: 132,
          }}
        />
        <Button
          type="submit"
          appearance="primary"
          icon={<Send24Filled />}
          disabled={busy || !prompt.trim()}
          style={{ flex: "0 0 auto", minWidth: 86 }}
        >
          Ask
        </Button>
      </form>
    </aside>
  );
}

// Convert the persisted message list into our transcript entries.
// Mirrors the logic in the legacy renderer's renderHistory().
function buildEntriesFromHistory(messages: StoredMessage[]): TranscriptEntry[] {
  const entries: TranscriptEntry[] = [];

  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (!message) continue;

    if (message.role === "user") {
      entries.push({
        kind: "message",
        id: `hist-user-${i}`,
        role: "user",
        text: message.content ?? "",
        markdown: false,
      });
      continue;
    }

    if (message.role === "assistant") {
      if (message.text && message.text.trim()) {
        entries.push({
          kind: "message",
          id: `hist-asst-${i}`,
          role: "assistant",
          text: message.text,
          markdown: true,
        });
      }

      if (Array.isArray(message.toolCalls) && message.toolCalls.length > 0) {
        const nextMessage = messages[i + 1];
        const resultsById = new Map<string, { content?: string }>();
        if (nextMessage && nextMessage.role === "tool_results" && Array.isArray(nextMessage.results)) {
          for (const r of nextMessage.results) {
            resultsById.set(r.toolCallId, r);
          }
        }

        for (const call of message.toolCalls) {
          const command = typeof call.arguments?.command === "string" ? call.arguments.command : "";
          const reason = typeof call.arguments?.reason === "string" ? call.arguments.reason : "";
          const r = resultsById.get(call.id);
          if (!r) {
            entries.push({
              kind: "tool",
              id: call.id,
              state: { command, reason, status: "pending" },
            });
            continue;
          }
          const parsed = parseStoredToolResult(r.content ?? "");
          const status: ToolCardState["status"] =
            parsed.exitCode === 0 || parsed.exitCode == null ? "success" : "error";
          entries.push({
            kind: "tool",
            id: call.id,
            state: {
              command,
              reason,
              status,
              exitCode: parsed.exitCode,
              timedOut: parsed.timedOut,
              durationMs: parsed.durationMs,
              output: parsed.output,
            },
          });
        }
      }
      continue;
    }

    // tool_results handled inline; ignore here.
  }

  return entries;
}

function parseStoredToolResult(content: string): {
  exitCode: number | null;
  output: string;
  timedOut: boolean;
  durationMs: number | null;
} {
  const result = { exitCode: null as number | null, output: content, timedOut: false, durationMs: null as number | null };
  const lines = content.split(/\r?\n/);
  if (lines.length < 3 || !lines[0]?.startsWith("$ ")) {
    return result;
  }
  const metaLine = lines[1] ?? "";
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
