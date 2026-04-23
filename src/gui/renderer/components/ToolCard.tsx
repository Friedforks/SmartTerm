// Agent tool-call card: shows the command, a reason (if any), and the result
// once it arrives. States: "pending" (spinner), "success" (exit 0),
// "error" (non-zero exit), and "rejected" (user skipped the approval prompt).
import { tokens, Spinner, Badge } from "@fluentui/react-components";

export interface ToolCardState {
  command: string;
  reason?: string;
  status: "pending" | "success" | "error" | "rejected";
  exitCode?: number | null;
  timedOut?: boolean;
  durationMs?: number | null;
  output?: string;
}

interface Props {
  state: ToolCardState;
}

export function ToolCard({ state }: Props) {
  const borderColor = state.status === "error" || state.status === "rejected"
    ? tokens.colorPaletteRedBorder2
    : state.status === "success"
      ? tokens.colorPaletteGreenBorder2
      : tokens.colorNeutralStroke2;

  return (
    <div
      className={`message tool-card ${state.status}`}
      style={{
        background: tokens.colorNeutralBackground2,
        border: `1px solid ${borderColor}`,
        borderRadius: tokens.borderRadiusMedium,
        padding: "8px 12px",
        marginBottom: 8,
        fontSize: 12,
        maxWidth: "100%",
        minWidth: 0,
        overflow: "hidden",
      }}
    >
      {state.reason ? (
        <div style={{ color: tokens.colorNeutralForeground3, marginBottom: 4 }}>
          {state.reason}
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 6, marginBottom: 6, minWidth: 0 }}>
        <span style={{ color: tokens.colorNeutralForeground3 }}>$</span>
        <code style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", flex: 1, minWidth: 0 }}>
          {state.command || "(empty command)"}
        </code>
      </div>
      <ToolResultBody state={state} />
    </div>
  );
}

function ToolResultBody({ state }: { state: ToolCardState }) {
  if (state.status === "pending") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, color: tokens.colorNeutralForeground3 }}>
        <Spinner size="tiny" />
        <span>running…</span>
      </div>
    );
  }

  if (state.status === "rejected") {
    return (
      <div style={{ color: tokens.colorPaletteRedForeground1 }}>Command not approved.</div>
    );
  }

  const parts: string[] = [];
  parts.push(`exit ${state.exitCode ?? "?"}`);
  if (state.timedOut) parts.push("timed out");
  if (typeof state.durationMs === "number" && Number.isFinite(state.durationMs)) {
    parts.push(`${(state.durationMs / 1000).toFixed(2)}s`);
  }

  return (
    <div>
      <div style={{ marginBottom: 4, display: "flex", gap: 6, alignItems: "center" }}>
        <Badge
          appearance="outline"
          color={state.status === "error" ? "danger" : "success"}
        >
          {parts.join(" · ")}
        </Badge>
      </div>
      {state.output ? (
        <pre
          className="tool-output"
          style={{
            background: tokens.colorNeutralBackground1,
            padding: "6px 8px",
            borderRadius: tokens.borderRadiusSmall,
            maxHeight: 260,
            maxWidth: "100%",
            overflow: "auto",
            fontSize: 11,
            margin: 0,
            whiteSpace: "pre-wrap",
            wordBreak: "break-all",
          }}
        >
          {truncate(state.output, 6000)}
        </pre>
      ) : null}
    </div>
  );
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n…[truncated ${text.length - maxChars} chars]`;
}
