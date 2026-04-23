// Inline approval prompt: Run / Skip for commands requested by the agent when
// approvalMode is "ask" (or "balanced" for write-ish commands).
import { useState } from "react";
import { Button, tokens } from "@fluentui/react-components";
import { aiterm, type AgentApprovalRequestEvent } from "../bridge";

interface Props {
  request: AgentApprovalRequestEvent;
  onResolved: (approved: boolean) => void;
}

export function ApprovalCard({ request, onResolved }: Props) {
  const [state, setState] = useState<"pending" | "allowed" | "skipped">("pending");

  const respond = async (approved: boolean) => {
    setState(approved ? "allowed" : "skipped");
    await aiterm.respondAgentApproval({ id: request.id, approved });
    onResolved(approved);
  };

  const borderColor = state === "pending"
    ? tokens.colorBrandStroke1
    : state === "allowed"
      ? tokens.colorPaletteGreenBorder2
      : tokens.colorPaletteRedBorder2;

  return (
    <div
      className={`message tool-card approval-card ${state}`}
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
      <div style={{ fontWeight: 600, marginBottom: 4 }}>Run this command?</div>
      {request.reason ? (
        <div style={{ color: tokens.colorNeutralForeground3, marginBottom: 4 }}>
          {request.reason}
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 6, marginBottom: 6, minWidth: 0 }}>
        <span style={{ color: tokens.colorNeutralForeground3 }}>$</span>
        <code style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", flex: 1, minWidth: 0 }}>
          {request.command || "(empty command)"}
        </code>
      </div>
      {state === "pending" ? (
        <div style={{ display: "flex", gap: 8 }}>
          <Button appearance="primary" size="small" onClick={() => respond(true)}>Run</Button>
          <Button appearance="subtle" size="small" onClick={() => respond(false)}>Skip</Button>
        </div>
      ) : (
        <div style={{ color: tokens.colorNeutralForeground3 }}>
          {state === "allowed" ? "Approved — running…" : "Skipped."}
        </div>
      )}
    </div>
  );
}
