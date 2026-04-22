import type { AgentProvider, AgentRoundRequest, AgentRoundResult } from "./agent-provider.js";

export function createMockProvider(): AgentProvider {
  return {
    name: "mock",
    async runRound(request: AgentRoundRequest): Promise<AgentRoundResult> {
      const lastUser = [...request.messages].reverse().find((m) => m.role === "user");
      const userText = lastUser && lastUser.role === "user" ? lastUser.content : "";

      const text = [
        "Mock AI mode is active because no API key is configured for the selected provider.",
        "",
        `You asked: ${userText}`,
        "",
        "Set an OpenAI or Anthropic API key in Settings (or export OPENAI_API_KEY / ANTHROPIC_API_KEY) to enable real tool-using agent turns.",
      ].join("\n");

      return {
        assistant: { role: "assistant", text, toolCalls: [] },
        stopReason: "end_turn",
      };
    },
  };
}
