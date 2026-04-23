// Big settings dialog: General (provider/model/keys/approval), Terminal
// (font), Appearance (theme toggle — this is new), and SSH profiles CRUD.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Caption1,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  Label,
  Option,
  Radio,
  RadioGroup,
  Select,
  Spinner,
  TabList,
  Tab,
  Textarea,
  Title3,
  tokens,
} from "@fluentui/react-components";
import {
  Add24Regular,
  Delete24Regular,
  Edit24Regular,
  FolderOpen24Regular,
} from "@fluentui/react-icons";
import {
  aiterm,
  type AppStatusEvent,
  type SettingsPayload,
  type SshProfile,
  type SshSuggestionPayload,
} from "../bridge";
import type { TerminalFontSettings } from "../storage";
import type { ThemeMode } from "../theme";

interface Props {
  open: boolean;
  initialPane?: string;
  font: TerminalFontSettings;
  themeMode: ThemeMode;
  onClose: () => void;
  onFontChange: (font: TerminalFontSettings) => void;
  onThemeChange: (mode: ThemeMode) => void;
  onStatusChange: (status: AppStatusEvent) => void;
}

type PaneKey = "general" | "terminal" | "appearance" | "ssh";

const FONT_FAMILIES: Array<{ label: string; value: string }> = [
  { label: "Menlo", value: 'Menlo, Monaco, "Courier New", monospace' },
  { label: "SF Mono", value: '"SF Mono", Menlo, Monaco, "Courier New", monospace' },
  { label: "JetBrains Mono", value: '"JetBrains Mono", Menlo, Monaco, "Courier New", monospace' },
  { label: "Fira Code", value: '"Fira Code", Menlo, Monaco, "Courier New", monospace' },
  { label: "Cascadia Code", value: '"Cascadia Code", Menlo, Monaco, "Courier New", monospace' },
  { label: "Courier New", value: '"Courier New", monospace' },
];

export function SettingsDialog({
  open,
  initialPane,
  font,
  themeMode,
  onClose,
  onFontChange,
  onThemeChange,
  onStatusChange,
}: Props) {
  const [pane, setPane] = useState<PaneKey>((initialPane as PaneKey) || "general");
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [fontDraft, setFontDraft] = useState<TerminalFontSettings>(font);
  const [provider, setProvider] = useState<"openai" | "anthropic">("openai");
  const [model, setModel] = useState("");
  const [approvalMode, setApprovalMode] = useState<AppStatusEvent["approvalMode"]>("ask");
  const [openaiKey, setOpenaiKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");

  const [sshProfiles, setSshProfiles] = useState<SshProfile[]>([]);
  const [editingProfile, setEditingProfile] = useState<SshProfile | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  // Load settings & profiles when the dialog opens.
  useEffect(() => {
    if (!open) return;
    setPane((initialPane as PaneKey) || "general");
    setLoading(true);
    void (async () => {
      const s = await aiterm.getSettings();
      setSettings(s);
      setProvider(s.provider);
      setModel(s.model);
      setApprovalMode(s.approvalMode);
      setOpenaiKey(s.openaiApiKey ?? "");
      setAnthropicKey(s.anthropicApiKey ?? "");
      const profiles = await aiterm.listSshProfiles();
      setSshProfiles(profiles);
      setFontDraft(font);
      setEditorOpen(false);
      setEditingProfile(null);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPane]);

  // Listen for an SSH editor prefill event fired by the suggestion banner.
  useEffect(() => {
    function handler(event: Event) {
      const detail = (event as CustomEvent<SshSuggestionPayload>).detail;
      if (!detail) return;
      setPane("ssh");
      setEditingProfile({
        id: "",
        name: detail.suggestedName ?? detail.host,
        host: detail.host,
        user: detail.user,
        port: detail.port,
        identityFile: detail.identityFile,
        extraArgs: detail.extraArgs,
        startupCommand: undefined,
      });
      setEditorOpen(true);
    }
    window.addEventListener("aiterm:ssh-editor-prefill", handler);
    return () => window.removeEventListener("aiterm:ssh-editor-prefill", handler);
  }, []);

  const save = useCallback(async () => {
    const nextStatus = await aiterm.saveSettings({
      defaultProvider: provider,
      defaultModel: model,
      approvalMode,
      openaiApiKey: openaiKey,
      anthropicApiKey: anthropicKey,
    });
    onStatusChange(nextStatus);
    onFontChange(fontDraft);
    onClose();
  }, [provider, model, approvalMode, openaiKey, anthropicKey, fontDraft, onClose, onFontChange, onStatusChange]);

  const _ = settings; // keep referenced so TS doesn't complain in minimal render paths
  void _;

  return (
    <Dialog open={open} onOpenChange={(_, data) => { if (!data.open) onClose(); }}>
      <DialogSurface style={{ maxWidth: 760, width: "92vw" }}>
        <DialogBody>
          <DialogTitle>Settings</DialogTitle>
          <DialogContent style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {loading ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: 20 }}>
                <Spinner size="tiny" /> <Caption1>Loading…</Caption1>
              </div>
            ) : (
              <>
                <TabList selectedValue={pane} onTabSelect={(_, data) => setPane(data.value as PaneKey)}>
                  <Tab value="general">General</Tab>
                  <Tab value="terminal">Terminal</Tab>
                  <Tab value="appearance">Appearance</Tab>
                  <Tab value="ssh">SSH Profiles</Tab>
                </TabList>

                {pane === "general" ? (
                  <GeneralPane
                    provider={provider}
                    onProviderChange={setProvider}
                    model={model}
                    onModelChange={setModel}
                    approvalMode={approvalMode}
                    onApprovalChange={setApprovalMode}
                    openaiKey={openaiKey}
                    onOpenaiKeyChange={setOpenaiKey}
                    anthropicKey={anthropicKey}
                    onAnthropicKeyChange={setAnthropicKey}
                  />
                ) : null}

                {pane === "terminal" ? (
                  <TerminalPane font={fontDraft} onChange={setFontDraft} />
                ) : null}

                {pane === "appearance" ? (
                  <AppearancePane themeMode={themeMode} onChange={onThemeChange} />
                ) : null}

                {pane === "ssh" ? (
                  <SshPane
                    profiles={sshProfiles}
                    editorOpen={editorOpen}
                    editingProfile={editingProfile}
                    onOpenEditor={(profile) => {
                      setEditingProfile(profile);
                      setEditorOpen(true);
                    }}
                    onCloseEditor={() => setEditorOpen(false)}
                    onChangeProfile={setEditingProfile}
                    onSaveProfile={async (profile) => {
                      try {
                        const next = await aiterm.saveSshProfile({ ...profile, id: profile.id || undefined });
                        setSshProfiles(next);
                        setEditorOpen(false);
                      } catch (err) {
                        window.alert(err instanceof Error ? err.message : String(err));
                      }
                    }}
                    onDeleteProfile={async (profile) => {
                      if (!window.confirm(`Delete SSH profile "${profile.name}"?`)) return;
                      const next = await aiterm.deleteSshProfile(profile.id);
                      setSshProfiles(next);
                    }}
                  />
                ) : null}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="subtle" onClick={onClose}>Close</Button>
            <Button appearance="primary" onClick={save} disabled={loading}>
              Save
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

// ------------------------------- General ----------------------------------

interface GeneralProps {
  provider: "openai" | "anthropic";
  onProviderChange: (p: "openai" | "anthropic") => void;
  model: string;
  onModelChange: (m: string) => void;
  approvalMode: AppStatusEvent["approvalMode"];
  onApprovalChange: (m: AppStatusEvent["approvalMode"]) => void;
  openaiKey: string;
  onOpenaiKeyChange: (v: string) => void;
  anthropicKey: string;
  onAnthropicKeyChange: (v: string) => void;
}

function GeneralPane(props: GeneralProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Field label="Provider">
        <Select
          value={props.provider}
          onChange={(_, data) => props.onProviderChange(data.value as "openai" | "anthropic")}
        >
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
        </Select>
      </Field>
      <Field label="Model">
        <Input value={props.model} onChange={(_, data) => props.onModelChange(data.value)} />
      </Field>
      <Field label="Approval Mode">
        <Select
          value={props.approvalMode}
          onChange={(_, data) => props.onApprovalChange(data.value as AppStatusEvent["approvalMode"])}
        >
          <option value="ask">Ask every command</option>
          <option value="balanced">Balanced (auto-allow read-only)</option>
          <option value="full-auto">Full Auto</option>
          <option value="locked">Locked (no commands)</option>
        </Select>
      </Field>
      <Field label="OpenAI API Key">
        <Input
          type="password"
          value={props.openaiKey}
          onChange={(_, data) => props.onOpenaiKeyChange(data.value)}
          placeholder="sk-..."
        />
      </Field>
      <Field label="Anthropic API Key">
        <Input
          type="password"
          value={props.anthropicKey}
          onChange={(_, data) => props.onAnthropicKeyChange(data.value)}
          placeholder="sk-ant-..."
        />
      </Field>
      <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
        Keys are saved under ~/.aiterm/secrets.json with 0600 perms. Masked values are preserved unless you type a new one.
      </Caption1>
    </div>
  );
}

// ------------------------------- Terminal ---------------------------------

function TerminalPane({ font, onChange }: { font: TerminalFontSettings; onChange: (f: TerminalFontSettings) => void }) {
  const fontLabel = useMemo(() => {
    return FONT_FAMILIES.find((f) => f.value === font.fontFamily)?.label ?? font.fontFamily;
  }, [font.fontFamily]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Field label="Font Family">
        <Dropdown
          value={fontLabel}
          selectedOptions={[font.fontFamily]}
          onOptionSelect={(_, data) => {
            if (typeof data.optionValue === "string") {
              onChange({ ...font, fontFamily: data.optionValue });
            }
          }}
        >
          {FONT_FAMILIES.map((f) => (
            <Option key={f.value} value={f.value}>{f.label}</Option>
          ))}
        </Dropdown>
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Font Size">
          <Input
            type="number"
            min={10}
            max={28}
            value={String(font.fontSize)}
            onChange={(_, data) => onChange({ ...font, fontSize: Number(data.value) || font.fontSize })}
          />
        </Field>
        <Field label="Line Height">
          <Input
            type="number"
            min={1}
            max={2}
            step={0.05}
            value={String(font.lineHeight)}
            onChange={(_, data) => onChange({ ...font, lineHeight: Number(data.value) || font.lineHeight })}
          />
        </Field>
      </div>
      <Checkbox
        checked={font.lineWrap}
        onChange={(_, data) => onChange({ ...font, lineWrap: Boolean(data.checked) })}
        label="Wrap long lines (uncheck to scroll horizontally)"
      />
      <Field label="Unwrapped width (columns)">
        <Input
          type="number"
          min={80}
          max={1000}
          step={10}
          value={String(font.unwrapCols)}
          onChange={(_, data) => onChange({ ...font, unwrapCols: Number(data.value) || font.unwrapCols })}
        />
      </Field>
    </div>
  );
}

// ------------------------------- Appearance -------------------------------

function AppearancePane({ themeMode, onChange }: { themeMode: ThemeMode; onChange: (mode: ThemeMode) => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Title3 as="h3" style={{ margin: 0 }}>Theme</Title3>
      <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
        Pick a light or dark palette for the entire app. Terminal colours follow the selection automatically.
      </Caption1>
      <RadioGroup
        value={themeMode}
        onChange={(_, data) => onChange(data.value as ThemeMode)}
      >
        <Radio value="light" label="Light" />
        <Radio value="dark" label="Dark" />
      </RadioGroup>
    </div>
  );
}

// ------------------------------- SSH Profiles ------------------------------

interface SshPaneProps {
  profiles: SshProfile[];
  editorOpen: boolean;
  editingProfile: SshProfile | null;
  onOpenEditor: (profile: SshProfile | null) => void;
  onCloseEditor: () => void;
  onChangeProfile: (profile: SshProfile | null) => void;
  onSaveProfile: (profile: SshProfile) => void;
  onDeleteProfile: (profile: SshProfile) => void;
}

function SshPane(props: SshPaneProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <Button
          appearance="secondary"
          icon={<Add24Regular />}
          onClick={() => props.onOpenEditor({
            id: "",
            name: "",
            host: "",
          })}
        >
          Add SSH profile
        </Button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {props.profiles.length === 0 ? (
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>No SSH profiles yet.</Caption1>
        ) : null}
        {props.profiles.map((profile) => {
          const host = profile.user ? `${profile.user}@${profile.host}` : profile.host;
          return (
            <div
              key={profile.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 10px",
                border: `1px solid ${tokens.colorNeutralStroke2}`,
                borderRadius: tokens.borderRadiusMedium,
                background: tokens.colorNeutralBackground2,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                <strong>{profile.name}</strong>
                <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                  {host}{profile.port ? `:${profile.port}` : ""}
                </Caption1>
              </div>
              <Button
                appearance="subtle"
                icon={<Edit24Regular />}
                onClick={() => props.onOpenEditor(profile)}
              >Edit</Button>
              <Button
                appearance="subtle"
                icon={<Delete24Regular />}
                onClick={() => props.onDeleteProfile(profile)}
              >Delete</Button>
            </div>
          );
        })}
      </div>

      {props.editorOpen && props.editingProfile ? (
        <SshEditorForm
          profile={props.editingProfile}
          onChange={props.onChangeProfile}
          onCancel={props.onCloseEditor}
          onSave={props.onSaveProfile}
        />
      ) : null}
    </div>
  );
}

interface SshEditorProps {
  profile: SshProfile;
  onChange: (profile: SshProfile) => void;
  onCancel: () => void;
  onSave: (profile: SshProfile) => void;
}

function SshEditorForm({ profile, onChange, onCancel, onSave }: SshEditorProps) {
  const set = <K extends keyof SshProfile>(key: K, value: SshProfile[K]) => {
    onChange({ ...profile, [key]: value });
  };

  const extraArgsText = Array.isArray(profile.extraArgs) ? profile.extraArgs.join(" ") : "";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 12,
        border: `1px solid ${tokens.colorNeutralStroke2}`,
        borderRadius: tokens.borderRadiusMedium,
      }}
    >
      <Field label="Name">
        <Input value={profile.name} onChange={(_, d) => set("name", d.value)} placeholder="prod-box" />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
        <Field label="Host">
          <Input value={profile.host} onChange={(_, d) => set("host", d.value)} placeholder="example.com" />
        </Field>
        <Field label="Port">
          <Input
            type="number"
            value={profile.port ? String(profile.port) : ""}
            onChange={(_, d) => set("port", d.value ? Number(d.value) : undefined)}
            placeholder="22"
          />
        </Field>
      </div>
      <Field label="User">
        <Input value={profile.user ?? ""} onChange={(_, d) => set("user", d.value || undefined)} placeholder="ubuntu" />
      </Field>
      <Field label="Identity file (SSH key — enables passwordless login)">
        <div style={{ display: "flex", gap: 6 }}>
          <Input
            style={{ flex: 1 }}
            value={profile.identityFile ?? ""}
            onChange={(_, d) => set("identityFile", d.value || undefined)}
            placeholder="~/.ssh/id_ed25519"
          />
          <Button
            appearance="secondary"
            icon={<FolderOpen24Regular />}
            onClick={async () => {
              const picked = await aiterm.pickIdentityFile();
              if (picked) set("identityFile", picked);
            }}
          >
            Browse…
          </Button>
        </div>
      </Field>
      <Field label="Password (optional; only used if no key file. Stored in plain text.)">
        <Input
          type="password"
          value={profile.password ?? ""}
          onChange={(_, d) => set("password", d.value || undefined)}
          placeholder="leave blank to type at the prompt"
        />
      </Field>
      <Field label="Extra ssh args (space separated, optional)">
        <Input
          value={extraArgsText}
          onChange={(_, d) => set("extraArgs", d.value.trim() ? d.value.trim().split(/\s+/) : undefined)}
          placeholder="-A -J jump.example.com"
        />
      </Field>
      <Field label="Startup command (optional; runs on remote)">
        <Input
          value={profile.startupCommand ?? ""}
          onChange={(_, d) => set("startupCommand", d.value || undefined)}
          placeholder="exec $SHELL -l"
        />
      </Field>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <Button appearance="subtle" onClick={onCancel}>Cancel</Button>
        <Button
          appearance="primary"
          onClick={() => {
            if (!profile.name.trim() || !profile.host.trim()) {
              window.alert("Name and Host are required.");
              return;
            }
            onSave(profile);
          }}
        >Save profile</Button>
      </div>
    </div>
  );
}

// Suppress unused Label import (we rely on Field's label instead).
void Label;
