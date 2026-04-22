import type { ApprovalMode, ShellProfile } from "../config/schema.js";

export interface CommandRecord {
  command: string;
  actor: "user" | "model";
  exitCode?: number | null;
  startedAt: string;
  durationMs?: number;
  outputExcerpt?: string;
}

export interface GitSnapshot {
  repoRoot: string | null;
  branch: string | null;
  dirtySummary: string | null;
}

export interface ContextSnapshot {
  platform: NodeJS.Platform;
  shellProfile: ShellProfile;
  shellExecutable: string | null;
  cwd: string;
  git: GitSnapshot;
  approvalMode: ApprovalMode;
  recentUserCommands: CommandRecord[];
  recentModelCommands: CommandRecord[];
  recentOutput: string;
  memorySummary: string | null;
  collectedAt: string;
}

export interface BuiltPromptPayload {
  systemPrompt: string;
  contextBlock: string;
  snapshot: ContextSnapshot;
}

