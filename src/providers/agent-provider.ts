export type ProviderName = "openai" | "anthropic" | "mock";

export interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AgentToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AgentToolResult {
  toolCallId: string;
  content: string;
  isError?: boolean;
}

export interface AgentUserMessage {
  role: "user";
  content: string;
}

export interface AgentAssistantMessage {
  role: "assistant";
  text: string;
  toolCalls: AgentToolCall[];
}

export interface AgentToolResultsMessage {
  role: "tool_results";
  results: AgentToolResult[];
}

export type AgentMessage = AgentUserMessage | AgentAssistantMessage | AgentToolResultsMessage;

export type AgentStopReason = "end_turn" | "tool_use" | "max_tokens" | "other";

export interface AgentRoundRequest {
  model: string;
  systemPrompt: string;
  messages: AgentMessage[];
  tools: AgentTool[];
  maxOutputTokens?: number;
}

export interface AgentRoundResult {
  assistant: AgentAssistantMessage;
  stopReason: AgentStopReason;
}

export interface AgentProvider {
  readonly name: ProviderName;
  runRound(request: AgentRoundRequest): Promise<AgentRoundResult>;
}
