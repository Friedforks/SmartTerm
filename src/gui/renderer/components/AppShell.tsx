// Top-level 3-column grid: chats | dividers | terminal | chat. The column
// widths live in React state (seeded from localStorage) so resizes re-render
// the whole tree and the xterm refits via its ResizeObserver.
import { useCallback, useEffect, useMemo, useState } from "react";
import { tokens, Button, Tooltip } from "@fluentui/react-components";
import {
  PanelLeftExpand24Regular,
  PanelRight24Regular,
} from "@fluentui/react-icons";
import { DraggableDivider } from "./DraggableDivider";
import {
  clampNumber,
  loadPanelWidths,
  saveChatWidth,
  saveChatsWidth,
  saveChatCollapsed,
  saveSidebarCollapsed,
  saveTerminalCollapsed,
} from "../storage";

const MIN_CHAT_WIDTH = 320;
const MIN_CHATS_WIDTH = 160;
const MAX_CHAT_WIDTH = 720;
const MAX_CHATS_WIDTH = 500;
const MIN_TERMINAL_WIDTH = 320;
const DIVIDER_WIDTH = 8;

interface Props {
  sidebar: React.ReactNode;
  terminal: React.ReactNode;
  chat: React.ReactNode;
  sidebarCollapsed: boolean;
  terminalCollapsed: boolean;
  chatCollapsed: boolean;
  onSidebarCollapsedChange: (collapsed: boolean) => void;
  onTerminalCollapsedChange: (collapsed: boolean) => void;
  onChatCollapsedChange: (collapsed: boolean) => void;
}

export function AppShell({
  sidebar,
  terminal,
  chat,
  sidebarCollapsed,
  terminalCollapsed,
  chatCollapsed,
  onSidebarCollapsedChange,
  onTerminalCollapsedChange,
  onChatCollapsedChange,
}: Props) {
  const initial = useMemo(loadPanelWidths, []);
  const [chatsWidth, setChatsWidth] = useState<number>(initial.chatsWidth);
  const [chatWidth, setChatWidth] = useState<number>(initial.chatWidth);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);

  // Persist on change.
  useEffect(() => { saveChatsWidth(chatsWidth); }, [chatsWidth]);
  useEffect(() => { saveChatWidth(chatWidth); }, [chatWidth]);
  useEffect(() => { saveSidebarCollapsed(sidebarCollapsed); }, [sidebarCollapsed]);
  useEffect(() => { saveTerminalCollapsed(terminalCollapsed); }, [terminalCollapsed]);
  useEffect(() => { saveChatCollapsed(chatCollapsed); }, [chatCollapsed]);

  const maxChatsWidth = useCallback(() => {
    const occupiedByChat = chatCollapsed ? 0 : chatWidth;
    const occupiedByDividers = (sidebarCollapsed ? 0 : DIVIDER_WIDTH) + (chatCollapsed || terminalCollapsed ? 0 : DIVIDER_WIDTH);
    return Math.max(
      MIN_CHATS_WIDTH,
      Math.min(MAX_CHATS_WIDTH, window.innerWidth - occupiedByChat - occupiedByDividers - MIN_TERMINAL_WIDTH)
    );
  }, [chatCollapsed, chatWidth, sidebarCollapsed, terminalCollapsed]);

  const maxChatWidth = useCallback(() => {
    const occupiedByChats = sidebarCollapsed ? 0 : chatsWidth;
    const occupiedByDividers = (sidebarCollapsed ? 0 : DIVIDER_WIDTH) + (chatCollapsed || terminalCollapsed ? 0 : DIVIDER_WIDTH);
    return Math.max(
      MIN_CHAT_WIDTH,
      Math.min(MAX_CHAT_WIDTH, window.innerWidth - occupiedByChats - occupiedByDividers - MIN_TERMINAL_WIDTH)
    );
  }, [chatCollapsed, chatsWidth, sidebarCollapsed, terminalCollapsed]);

  const onDragLeft = useCallback((delta: number) => {
    setChatsWidth((prev) => clampNumber(prev + delta, MIN_CHATS_WIDTH, maxChatsWidth(), prev));
  }, [maxChatsWidth]);

  const onDragRight = useCallback((delta: number) => {
    setChatWidth((prev) => clampNumber(prev - delta, MIN_CHAT_WIDTH, maxChatWidth(), prev));
  }, [maxChatWidth]);

  useEffect(() => {
    const clampPanelsToWindow = () => {
      setChatsWidth((prev) => clampNumber(prev, MIN_CHATS_WIDTH, maxChatsWidth(), prev));
      setChatWidth((prev) => clampNumber(prev, MIN_CHAT_WIDTH, maxChatWidth(), prev));
      window.dispatchEvent(new Event("resize"));
    };
    clampPanelsToWindow();
    window.addEventListener("resize", clampPanelsToWindow);
    return () => window.removeEventListener("resize", clampPanelsToWindow);
  }, [maxChatWidth, maxChatsWidth]);

  const finishDividerDrag = useCallback(() => {
    setIsDraggingDivider(false);
    window.dispatchEvent(new Event("resize"));
  }, []);

  const gridTemplate = [
    sidebarCollapsed ? "0" : `minmax(0, ${chatsWidth}px)`,
    sidebarCollapsed ? "0" : `${DIVIDER_WIDTH}px`,
    terminalCollapsed ? "0" : "minmax(0, 1fr)",
    terminalCollapsed || chatCollapsed ? "0" : `${DIVIDER_WIDTH}px`,
    chatCollapsed ? "0" : terminalCollapsed ? "minmax(0, 1fr)" : `minmax(${MIN_CHAT_WIDTH}px, ${chatWidth}px)`,
  ].join(" ");

  return (
    <main
      className="app-shell"
      style={{
        position: "fixed",
        inset: 0,
        display: "grid",
        gridTemplateColumns: gridTemplate,
        gridTemplateRows: "1fr",
        background: tokens.colorNeutralBackground1,
        color: tokens.colorNeutralForeground1,
        overflow: "hidden",
        transition: isDraggingDivider ? "none" : "grid-template-columns 180ms ease",
      }}
    >
      {sidebarCollapsed ? (
        <div style={{ position: "fixed", top: 10, left: 10, zIndex: 20 }}>
          <Tooltip content="Show chats" relationship="label">
            <Button
              size="small"
              appearance="secondary"
              icon={<PanelLeftExpand24Regular />}
              onClick={() => onSidebarCollapsedChange(false)}
              aria-label="Show chats"
            >
              Chats
            </Button>
          </Tooltip>
        </div>
      ) : null}

      {chatCollapsed ? (
        <div style={{ position: "fixed", top: 10, right: 10, zIndex: 20 }}>
          <Tooltip content="Show chat" relationship="label">
            <Button
              size="small"
              appearance="secondary"
              icon={<PanelRight24Regular />}
              onClick={() => onChatCollapsedChange(false)}
              aria-label="Show chat"
            >
              Chat
            </Button>
          </Tooltip>
        </div>
      ) : null}

      <div className={sidebarCollapsed ? "panel-hidden-left" : "panel-visible"} style={{ gridColumn: 1, minWidth: 0, height: "100%", overflow: "hidden" }}>
        {sidebar}
      </div>

      <div className={sidebarCollapsed ? "panel-hidden-left" : "panel-visible"} style={{ gridColumn: 2, overflow: "hidden" }}>
        <DraggableDivider
          onDrag={onDragLeft}
          onDragStart={() => setIsDraggingDivider(true)}
          onDragEnd={finishDividerDrag}
        />
      </div>

      <div
        style={{
          gridColumn: 3,
          minWidth: 0,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          position: "relative",
          opacity: terminalCollapsed ? 0 : 1,
          pointerEvents: terminalCollapsed ? "none" : "auto",
          transform: terminalCollapsed ? "translateX(-10px)" : "translateX(0)",
          transition: "opacity 160ms ease, transform 180ms ease",
        }}
      >
        {terminal}
      </div>

      <div className={terminalCollapsed || chatCollapsed ? "panel-faded" : "panel-visible"} style={{ gridColumn: 4, overflow: "hidden" }}>
        <DraggableDivider
          onDrag={onDragRight}
          onDragStart={() => setIsDraggingDivider(true)}
          onDragEnd={finishDividerDrag}
        />
      </div>

      <div
        style={{
          gridColumn: 5,
          minWidth: 0,
          height: "100%",
          overflow: "hidden",
          position: "relative",
          opacity: chatCollapsed ? 0 : 1,
          pointerEvents: chatCollapsed ? "none" : "auto",
          transform: chatCollapsed ? "translateX(10px)" : "translateX(0)",
          transition: "opacity 160ms ease, transform 180ms ease",
        }}
      >
        {terminalCollapsed ? (
          <div style={{ position: "absolute", top: 10, left: 10, zIndex: 5 }}>
            <Tooltip content="Show terminal" relationship="label">
              <Button
                size="small"
                appearance="secondary"
                icon={<PanelRight24Regular />}
                onClick={() => onTerminalCollapsedChange(false)}
                aria-label="Show terminal"
              >
                Terminal
              </Button>
            </Tooltip>
          </div>
        ) : null}
        {chat}
      </div>
    </main>
  );
}
