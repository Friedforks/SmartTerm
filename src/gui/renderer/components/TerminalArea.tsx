// Middle column: top bar with tab strip + model label, optional SSH banner,
// and the stack of <TerminalHost> elements.
import { useEffect, useState } from "react";
import {
  Button,
  Caption1,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  PanelRightContract24Regular,
  Settings24Regular,
} from "@fluentui/react-icons";
import { aiterm, type AppStatusEvent, type SshProfile, type SshSuggestionPayload, type TabSummary } from "../bridge";
import { TabStrip } from "./TabStrip";
import { NewTabMenu } from "./NewTabMenu";
import { SshSuggestionBanner } from "./SshSuggestionBanner";
import { TerminalHost } from "./TerminalHost";
import type { TerminalFontSettings } from "../storage";
import type { ThemeMode } from "../theme";

interface Props {
  tabs: TabSummary[];
  activeTabId: string | null;
  status: AppStatusEvent | null;
  font: TerminalFontSettings;
  themeMode: ThemeMode;
  layoutVersion: number;
  onHideTerminal: () => void;
  onOpenSettings: (pane?: string) => void;
  onOpenSshSettings: () => void;
}

export function TerminalArea({
  tabs,
  activeTabId,
  status,
  font,
  themeMode,
  layoutVersion,
  onHideTerminal,
  onOpenSettings,
  onOpenSshSettings,
}: Props) {
  const [sshProfiles, setSshProfiles] = useState<SshProfile[]>([]);
  const [suggestion, setSuggestion] = useState<SshSuggestionPayload | null>(null);

  useEffect(() => {
    void aiterm.listSshProfiles().then(setSshProfiles);
    const unsub = aiterm.onSshSuggestion((payload) => setSuggestion(payload));
    return () => {
      unsub();
    };
  }, []);

  const statusLabel = status
    ? `${status.provider} · ${status.model} · ${status.approvalMode}`
    : "loading…";

  return (
    <section className="terminal-region">
      <header
        className="topbar"
        style={{
          background: tokens.colorNeutralBackground2,
          borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
        }}
      >
        <div style={{ flex: "1 1 auto", minWidth: 0, overflow: "hidden" }}>
          <TabStrip tabs={tabs} activeId={activeTabId} />
        </div>
        <div className="tab-actions" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <NewTabMenu profiles={sshProfiles} onOpenSshSettings={onOpenSshSettings} />
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>{statusLabel}</Caption1>
          <Tooltip content="Hide terminal" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<PanelRightContract24Regular />}
              onClick={onHideTerminal}
              aria-label="Hide terminal"
            />
          </Tooltip>
          <Tooltip content="Settings" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<Settings24Regular />}
              onClick={() => onOpenSettings()}
              aria-label="Settings"
            />
          </Tooltip>
        </div>
      </header>

      <SshSuggestionBanner
        suggestion={suggestion}
        onDismiss={() => setSuggestion(null)}
        onSave={() => {
          const current = suggestion;
          if (!current) return;
          setSuggestion(null);
          onOpenSettings("ssh");
          // The settings dialog will read the banner target from context we stash on window.
          // Simpler path: broadcast a custom event the SettingsDialog listens for.
          window.dispatchEvent(new CustomEvent<SshSuggestionPayload>("aiterm:ssh-editor-prefill", { detail: current }));
        }}
      />

      <div
        className="terminal-stack"
        style={{
          position: "relative",
          flex: "1 1 auto",
          width: "100%",
          minWidth: 0,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {tabs.map((tab) => (
          <TerminalHost
            key={tab.id}
            tabId={tab.id}
            active={tab.id === activeTabId}
            font={font}
            themeMode={themeMode}
            layoutVersion={layoutVersion}
          />
        ))}
      </div>
    </section>
  );
}
