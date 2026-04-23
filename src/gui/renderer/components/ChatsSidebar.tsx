// Left column: list of chats with a "+" button at the top and per-row click-to-activate.
import { useMemo } from "react";
import {
  Button,
  Caption1,
  Subtitle2,
  Tooltip,
  tokens,
  mergeClasses,
} from "@fluentui/react-components";
import { Add24Regular, PanelLeftContract24Regular } from "@fluentui/react-icons";
import type { ChatSummary } from "../bridge";
import { aiterm } from "../bridge";

interface Props {
  chats: ChatSummary[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onCollapse: () => void;
}

export function ChatsSidebar({ chats, activeId, onActivate, onCollapse }: Props) {
  const sorted = useMemo(() => [...chats].sort((a, b) => b.updatedAt - a.updatedAt), [chats]);

  return (
    <aside
      className="chats-region"
      style={{
        background: tokens.colorNeutralBackground2,
        borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 12px",
          borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
          gap: 6,
        }}
      >
        <Subtitle2 style={{ margin: 0 }}>Chats</Subtitle2>
        <div style={{ display: "flex", gap: 4 }}>
          <Tooltip content="New chat" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<Add24Regular />}
              onClick={async () => {
                const created = await aiterm.createChat();
                onActivate(created.summary.id);
              }}
              aria-label="New chat"
            />
          </Tooltip>
          <Tooltip content="Hide chats" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<PanelLeftContract24Regular />}
              onClick={onCollapse}
              aria-label="Hide chats"
            />
          </Tooltip>
        </div>
      </header>

      <div
        className="chats-list"
        style={{
          flex: "1 1 auto",
          minHeight: 0,
          overflowY: "auto",
          padding: 4,
          scrollbarGutter: "stable",
        }}
      >
        {sorted.length === 0 ? (
          <Caption1 style={{ padding: 12, color: tokens.colorNeutralForeground3 }}>
            No chats yet. Click + to create one.
          </Caption1>
        ) : null}
        {sorted.map((chat) => {
          const isActive = chat.id === activeId;
          const when = new Date(chat.updatedAt);
          return (
            <button
              key={chat.id}
              type="button"
              onClick={() => onActivate(chat.id)}
              className={mergeClasses("chat-item", isActive ? "chat-item-active" : "")}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "8px 10px",
                borderRadius: tokens.borderRadiusMedium,
                border: "none",
                cursor: "pointer",
                marginBottom: 2,
                background: isActive ? tokens.colorBrandBackground2 : "transparent",
                color: isActive ? tokens.colorNeutralForeground1 : tokens.colorNeutralForeground2,
              }}
            >
              <div style={{
                fontWeight: 600,
                fontSize: 13,
                whiteSpace: "nowrap",
                textOverflow: "ellipsis",
                overflow: "hidden",
              }}>
                {chat.title}
              </div>
              <div style={{
                fontSize: 11,
                color: tokens.colorNeutralForeground3,
                marginTop: 2,
              }}>
                {chat.messageCount} msg · {when.toLocaleDateString()} {when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
