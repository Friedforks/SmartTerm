import type { ApprovalMode } from "../config/schema.js";

export type CommandRisk = "read-only" | "file-modification" | "package-install" | "network" | "interactive" | "destructive" | "unknown";

export interface CommandClassification {
  risk: CommandRisk;
  reasons: string[];
  requiresApproval: boolean;
  blocked: boolean;
}

export interface ApprovalRequest {
  command: string;
  mode: ApprovalMode;
  cwd: string;
  classification: CommandClassification;
}

export interface ApprovalDecision {
  approved: boolean;
  reason: string;
  mode: ApprovalMode;
}

export interface ApprovalPolicy {
  classifyCommand(command: string): CommandClassification;
  decide(request: ApprovalRequest): Promise<ApprovalDecision>;
}

