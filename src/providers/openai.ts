import type {
  AgentAssistantMessage,
  AgentProvider,
  AgentRoundRequest,
  AgentRoundResult,
  AgentStopReason,
  AgentToolCall,
} from "./agent-provider.js";

export function createOpenAIProvider(apiKey: string): AgentProvider {
  return {
    name: "openai",
    async runRound(request: AgentRoundRequest): Promise<AgentRoundResult> {
      return runOpenAIRound(request, apiKey);
    },
  };
}

interface OpenAIToolCall {
  id?: unknown;
  function?: { name?: unknown; arguments?: unknown };
}

interface OpenAIChoice {
  message?: { content?: unknown; tool_calls?: unknown };
  finish_reason?: unknown;
}

async function runOpenAIRound(request: AgentRoundRequest, apiKey: string): Promise<AgentRoundResult> {
  const body = JSON.stringify({
    model: request.model,
    messages: toOpenAIMessages(request),
    tools: request.tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    })),
    tool_choice: "auto",
    max_completion_tokens: request.maxOutputTokens ?? 2048,
  });

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body,
  });

  const json = await readJson(response, "OpenAI");
  const choices = Array.isArray(json.choices) ? (json.choices as OpenAIChoice[]) : [];
  const choice = choices[0];
  const message = choice?.message ?? {};
  const text = typeof message.content === "string" ? message.content : "";
  const rawToolCalls = Array.isArray(message.tool_calls) ? (message.tool_calls as OpenAIToolCall[]) : [];

  const toolCalls: AgentToolCall[] = rawToolCalls.flatMap((tc) => {
    if (!tc || typeof tc.id !== "string" || !tc.function) {
      return [];
    }

    const name = typeof tc.function.name === "string" ? tc.function.name : "";
    if (!name) {
      return [];
    }

    return [{
      id: tc.id,
      name,
      arguments: parseArguments(tc.function.arguments),
    }];
  });

  const assistant: AgentAssistantMessage = { role: "assistant", text, toolCalls };

  return {
    assistant,
    stopReason: mapStopReason(choice?.finish_reason),
  };
}

function toOpenAIMessages(request: AgentRoundRequest): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  result.push({ role: "system", content: request.systemPrompt });

  for (const message of request.messages) {
    if (message.role === "user") {
      result.push({ role: "user", content: message.content });
      continue;
    }

    if (message.role === "assistant") {
      const entry: Record<string, unknown> = {
        role: "assistant",
        content: message.text || null,
      };

      if (message.toolCalls.length > 0) {
        entry.tool_calls = message.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments),
          },
        }));
      }

      result.push(entry);
      continue;
    }

    for (const r of message.results) {
      result.push({
        role: "tool",
        tool_call_id: r.toolCallId,
        content: r.content,
      });
    }
  }

  return result;
}

function parseArguments(value: unknown): Record<string, unknown> {
  if (typeof value !== "string" || !value.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function mapStopReason(reason: unknown): AgentStopReason {
  if (reason === "tool_calls") return "tool_use";
  if (reason === "stop") return "end_turn";
  if (reason === "length") return "max_tokens";
  return "other";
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
