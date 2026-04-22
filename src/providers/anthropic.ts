import type {
  AgentAssistantMessage,
  AgentProvider,
  AgentRoundRequest,
  AgentRoundResult,
  AgentStopReason,
  AgentToolCall,
} from "./agent-provider.js";

export function createAnthropicProvider(apiKey: string): AgentProvider {
  return {
    name: "anthropic",
    async runRound(request: AgentRoundRequest): Promise<AgentRoundResult> {
      return runAnthropicRound(request, apiKey);
    },
  };
}

interface AnthropicContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
}

async function runAnthropicRound(request: AgentRoundRequest, apiKey: string): Promise<AgentRoundResult> {
  const body = JSON.stringify({
    model: request.model,
    max_tokens: request.maxOutputTokens ?? 2048,
    system: request.systemPrompt,
    tools: request.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.parameters,
    })),
    messages: toAnthropicMessages(request),
  });

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body,
  });

  const json = await readJson(response, "Anthropic");
  const content = Array.isArray(json.content) ? (json.content as AnthropicContentBlock[]) : [];

  let text = "";
  const toolCalls: AgentToolCall[] = [];

  for (const block of content) {
    if (!block || typeof block !== "object") {
      continue;
    }

    if (block.type === "text" && typeof block.text === "string") {
      text += block.text;
      continue;
    }

    if (block.type === "tool_use" && typeof block.id === "string" && typeof block.name === "string") {
      toolCalls.push({
        id: block.id,
        name: block.name,
        arguments: isPlainObject(block.input) ? block.input : {},
      });
    }
  }

  const assistant: AgentAssistantMessage = { role: "assistant", text, toolCalls };

  return {
    assistant,
    stopReason: mapStopReason(json.stop_reason),
  };
}

function toAnthropicMessages(request: AgentRoundRequest): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];

  for (const message of request.messages) {
    if (message.role === "user") {
      result.push({ role: "user", content: message.content });
      continue;
    }

    if (message.role === "assistant") {
      const blocks: Array<Record<string, unknown>> = [];

      if (message.text) {
        blocks.push({ type: "text", text: message.text });
      }

      for (const call of message.toolCalls) {
        blocks.push({
          type: "tool_use",
          id: call.id,
          name: call.name,
          input: call.arguments,
        });
      }

      if (blocks.length === 0) {
        continue;
      }

      result.push({ role: "assistant", content: blocks });
      continue;
    }

    result.push({
      role: "user",
      content: message.results.map((r) => ({
        type: "tool_result",
        tool_use_id: r.toolCallId,
        content: r.content,
        is_error: Boolean(r.isError),
      })),
    });
  }

  return result;
}

function mapStopReason(reason: unknown): AgentStopReason {
  if (reason === "end_turn") return "end_turn";
  if (reason === "tool_use") return "tool_use";
  if (reason === "max_tokens") return "max_tokens";
  return "other";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJson(response: Response, label: string): Promise<Record<string, unknown>> {
  const text = await response.text();
  let json: Record<string, unknown>;

  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }

  if (!response.ok) {
    const detail = extractErrorMessage(json) ?? text;
    throw new Error(`${label} request failed (${response.status}): ${detail}`);
  }

  return json;
}

function extractErrorMessage(json: Record<string, unknown>): string | null {
  const error = json.error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return null;
}
