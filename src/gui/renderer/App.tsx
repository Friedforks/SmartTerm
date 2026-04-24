// Root component — wraps the whole UI in FluentProvider, owns global state
// (tabs list, chats list, status, theme, font), and wires IPC subscriptions.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FluentProvider } from "@fluentui/react-components";
import { aiterm, type AppStatusEvent, type ChatsListPayload, type TabsListPayload } from "./bridge";
import { fluentThemeFor, loadThemeMode, saveThemeMode, type ThemeMode } from "./theme";
import {
  loadPanelWidths,
  loadTerminalFontSettings,
  saveTerminalFontSettings,
  type TerminalFontSettings,
} from "./storage";
import { AppShell } from "./components/AppShell";
import { ChatsSidebar } from "./components/ChatsSidebar";
import { TerminalArea } from "./components/TerminalArea";
import { ChatPanel } from "./components/ChatPanel";
import { SettingsDialog } from "./components/SettingsDialog";

export function App() {
  const initialPanels = useMemo(loadPanelWidths, []);
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadThemeMode);
  const [font, setFont] = useState<TerminalFontSettings>(loadTerminalFontSettings);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(initialPanels.sidebarCollapsed);
  const [terminalCollapsed, setTerminalCollapsed] = useState<boolean>(
    initialPanels.sidebarCollapsed ? false : initialPanels.terminalCollapsed
  );
  const [chatCollapsed, setChatCollapsed] = useState<boolean>(initialPanels.chatCollapsed);
  const [layoutVersion, setLayoutVersion] = useState(0);

  const [tabsPayload, setTabsPayload] = useState<TabsListPayload>({ tabs: [], activeId: null });
  const [chatsPayload, setChatsPayload] = useState<ChatsListPayload>({ chats: [], activeId: null });
  const [status, setStatus] = useState<AppStatusEvent | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPane, setSettingsPane] = useState<string | undefined>(undefined);

  // Keep the HTML theme attribute in sync so xterm.css + our CSS can pivot.
  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
  }, [themeMode]);

  // Initial bootstrap — fetch tabs + chats, creating a default tab if needed.
  useEffect(() => {
    void (async () => {
      let tabs = await aiterm.listTabs();
      if (!tabs.tabs.length) {
        await aiterm.createTab({ kind: "local" });
        tabs = await aiterm.listTabs();
      }
      setTabsPayload(tabs);

      const chats = await aiterm.listChats();
      setChatsPayload(chats);
    })();
  }, []);

  // Tabs + chats + status streams.
  useEffect(() => {
    const unsubTabs = aiterm.onTabsList(setTabsPayload);
    const unsubChats = aiterm.onChatsList(setChatsPayload);
    const unsubStatus = aiterm.onStatus(setStatus);
    const unsubOpenSettings = aiterm.onOpenSettings(() => {
      setSettingsPane(undefined);
      setSettingsOpen(true);
    });
    return () => {
      unsubTabs();
      unsubChats();
      unsubStatus();
      unsubOpenSettings();
    };
  }, []);

  const activateChat = useCallback(async (id: string) => {
    await aiterm.activateChat(id);
    setChatsPayload((prev) => ({ ...prev, activeId: id }));
  }, []);

  const refreshChats = useCallback(async () => {
    const list = await aiterm.listChats();
    setChatsPayload(list);
  }, []);

  const changeTheme = useCallback((mode: ThemeMode) => {
    setThemeMode(mode);
    saveThemeMode(mode);
  }, []);

  const changeFont = useCallback((next: TerminalFontSettings) => {
    setFont(next);
    saveTerminalFontSettings(next);
  }, []);

  const openSettings = useCallback((pane?: string) => {
    setSettingsPane(pane);
    setSettingsOpen(true);
  }, []);

  const collapseChats = useCallback(() => {
    setTerminalCollapsed(false);
    setSidebarCollapsed(true);
  }, []);

  const setSidebarCollapsedAndRefit = useCallback((collapsed: boolean) => {
    setSidebarCollapsed(collapsed);
    if (collapsed) {
      setTerminalCollapsed(false);
    }
    setLayoutVersion((value) => value + 1);
  }, []);

  const setTerminalCollapsedAndRefit = useCallback((collapsed: boolean) => {
    setTerminalCollapsed(collapsed);
    if (collapsed) {
      setChatCollapsed(false);
    }
    setLayoutVersion((value) => value + 1);
  }, []);

  const setChatCollapsedAndRefit = useCallback((collapsed: boolean) => {
    setChatCollapsed(collapsed);
    if (collapsed) {
      setTerminalCollapsed(false);
    }
    setLayoutVersion((value) => value + 1);
  }, []);

  const activeChatSummary = useMemo(
    () => chatsPayload.chats.find((c) => c.id === chatsPayload.activeId) ?? null,
    [chatsPayload]
  );

  // @ts-ignore
  return (
    <FluentProvider theme={fluentThemeFor(themeMode)} style={{ height: "100%" }}>
      <AppShell
        sidebarCollapsed={sidebarCollapsed}
        terminalCollapsed={terminalCollapsed}
        chatCollapsed={chatCollapsed}
        onSidebarCollapsedChange={setSidebarCollapsedAndRefit}
        onTerminalCollapsedChange={setTerminalCollapsedAndRefit}
        onChatCollapsedChange={setChatCollapsedAndRefit}
        sidebar={
          <ChatsSidebar
            chats={chatsPayload.chats}
            activeId={chatsPayload.activeId}
            onActivate={activateChat}
            onCollapse={() => {
              collapseChats();
              setLayoutVersion((value) => value + 1);
            }}
          />
        }
        terminal={
          <TerminalArea
            tabs={tabsPayload.tabs}
            activeTabId={tabsPayload.activeId}
            status={status}
            font={font}
            themeMode={themeMode}
            layoutVersion={layoutVersion}
            onHideTerminal={() => setTerminalCollapsedAndRefit(true)}
            onOpenSettings={openSettings}
            onOpenSshSettings={() => openSettings("ssh")}
          />
        }
        chat={
          <ChatPanel
            activeChat={activeChatSummary}
            status={status}
            onCollapse={() => setChatCollapsedAndRefit(true)}
            onChatsRefresh={() => { void refreshChats(); }}
          />
        }
      />
      <SettingsDialog
        open={settingsOpen}
        initialPane={settingsPane}
        font={font}
        themeMode={themeMode}
        onClose={() => setSettingsOpen(false)}
        onFontChange={changeFont}
        onThemeChange={changeTheme}
        onStatusChange={setStatus}
      />
    </FluentProvider>
  );
}
