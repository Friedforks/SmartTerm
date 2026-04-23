import type { AppConfig } from "../config/schema.js";
import { createAnthropicProvider } from "../providers/anthropic.js";
import { createMockProvider } from "../providers/mock.js";
import { createOpenAIProvider } from "../providers/openai.js";
import type {
  AgentMessage,
  AgentProvider,
  AgentTool,
  AgentToolCall,
  AgentToolResult,
  ProviderName,
} from "../providers/agent-provider.js";

export interface AgentRunBashResult {
  output: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
}

export interface AgentRunBashInput {
  command: string;
  timeoutSeconds?: number;
}

export type AgentRunBash = (input: AgentRunBashInput) => Promise<AgentRunBashResult>;

export type AgentApprover = (call: AgentToolCall) => Promise<boolean>;

export interface AgentEvents {
  onAssistantText?: (text: string) => void;
  onToolCall?: (call: AgentToolCall) => void;
  onToolResult?: (call: AgentToolCall, result: AgentRunBashResult | { rejected: true }) => void;
  onNotice?: (message: string) => void;
  onError?: (error: Error) => void;
}

export interface AgentTurnInput {
  userMessage: string;
  history: AgentMessage[];
  runBash: AgentRunBash;
  approveCommand?: AgentApprover;
  cwd: string;
  shellExecutable: string;
  recentMainShellOutput: string;
  config: AppConfig;
  apiKeys: { openai?: string; anthropic?: string };
  events?: AgentEvents;
  maxRounds?: number;
}

export interface AgentTurnResult {
  provider: ProviderName;
  finalText: string;
  updatedHistory: AgentMessage[];
}

const RUN_BASH_TOOL: AgentTool = {
  name: "run_bash",
  description:
    "Run a single shell command in the user's persistent shell and return the combined stdout/stderr plus the exit code. " +
    "The shell keeps state between calls: previous cd, exported variables, aliases and shell functions remain active. " +
    "Prefer small, composable commands; chain with && or ; when useful. Avoid interactive programs (vim, less, sudo password prompts).",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      command: {
        type: "string",
        description: "The shell command to run (bash/zsh syntax on macOS and Linux, PowerShell on Windows).",
      },
      timeout_seconds: {
        type: "number",
        description: "Optional timeout in seconds. Defaults to 45. Maximum 300.",
      },
      reason: {
        type: "string",
        description: "A short user-visible explanation of why you are running this command.",
      },
    },
    required: ["command"],
  },
};

export async function runAgentTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
  const provider = selectProvider(input.config.defaultProvider, input.apiKeys);
  const systemPrompt = buildSystemPrompt(input, provider.name);
  const history: AgentMessage[] = [...input.history, { role: "user", content: input.userMessage }];
  const maxRounds = input.maxRounds ?? 8;

  let finalText = "";

  for (let round = 0; round < maxRounds; round += 1) {
    const result = await provider.runRound({
      model: input.config.defaultModel,
      systemPrompt,
      messages: history,
      tools: [RUN_BASH_TOOL],
    });

    history.push(result.assistant);

    if (result.assistant.text) {
      finalText = result.assistant.text;
      input.events?.onAssistantText?.(result.assistant.text);
    }

    if (result.assistant.toolCalls.length === 0 || result.stopReason !== "tool_use") {
      return { provider: provider.name, finalText, updatedHistory: history };
    }

    const toolResults: AgentToolResult[] = [];

    for (const call of result.assistant.toolCalls) {
      input.events?.onToolCall?.(call);

      if (call.name !== RUN_BASH_TOOL.name) {
        toolResults.push({
          toolCallId: call.id,
          content: `Unknown tool "${call.name}". Available tools: ${RUN_BASH_TOOL.name}.`,
          isError: true,
        });
        continue;
      }

      const command = typeof call.arguments.command === "string" ? call.arguments.command.trim() : "";
      const timeoutArg = call.arguments.timeout_seconds;
      const timeoutSeconds = typeof timeoutArg === "number" && Number.isFinite(timeoutArg)
        ? Math.min(300, Math.max(1, Math.floor(timeoutArg)))
        : undefined;

      if (!command) {
        toolResults.push({
          toolCallId: call.id,
          content: "Error: command must be a non-empty string.",
          isError: true,
        });
        continue;
      }

      if (input.approveCommand) {
        const approved = await input.approveCommand(call);
        if (!approved) {
          input.events?.onToolResult?.(call, { rejected: true });
          toolResults.push({
            toolCallId: call.id,
            content: "User declined to run this command. Choose a different approach or stop here.",
            isError: true,
          });
          continue;
        }
      }

      try {
        const execution = await input.runBash({ command, timeoutSeconds });
        input.events?.onToolResult?.(call, execution);
        toolResults.push({
          toolCallId: call.id,
          content: formatToolResultPayload(command, execution),
          isError: execution.exitCode !== null && execution.exitCode !== 0,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        input.events?.onError?.(error instanceof Error ? error : new Error(message));
        toolResults.push({
          toolCallId: call.id,
          content: `Error running command: ${message}`,
          isError: true,
        });
      }
    }

    history.push({ role: "tool_results", results: toolResults });
  }

  input.events?.onNotice?.(`Agent stopped after ${maxRounds} rounds without a final answer.`);
  return { provider: provider.name, finalText, updatedHistory: history };
}

function selectProvider(preferred: AppConfig["defaultProvider"], apiKeys: { openai?: string; anthropic?: string }): AgentProvider {
  if (preferred === "openai" && apiKeys.openai) {
    return createOpenAIProvider(apiKeys.openai);
  }

  if (preferred === "anthropic" && apiKeys.anthropic) {
    return createAnthropicProvider(apiKeys.anthropic);
  }

  if (apiKeys.openai) {
    return createOpenAIProvider(apiKeys.openai);
  }

  if (apiKeys.anthropic) {
    return createAnthropicProvider(apiKeys.anthropic);
  }

  return createMockProvider();
}

function buildSystemPrompt(input: AgentTurnInput, activeProvider: ProviderName): string {
  const recent = input.recentMainShellOutput.trim();

  const isRemote = input.cwd === "(remote)";

  return [
    "You are AiTerm, an AI agent embedded in a developer terminal application.",
    `Current LLM provider/model: ${activeProvider} / ${input.config.defaultModel}. If the user asks what model or provider you are using, answer with this provider and model instead of saying you cannot tell.`,
    "Commands you issue via `run_bash` execute in the user's currently active terminal tab, so the user sees the live output (and any prompts, errors, progress bars) as you work. Your tool_result payload contains the same output with shell-internal markers stripped.",
    isRemote
      ? "The active tab is an SSH session — your commands run on the remote host. The local filesystem is NOT accessible here. Run `pwd` if you need to confirm the remote working directory; do not assume a local path."
      : "The active tab is a local shell. The working directory below is the user's local shell.",
    "The shell is persistent: previous cd, exported variables, aliases, and shell functions stay in effect across tool calls.",
    "Behave like a careful coding agent: form a short plan, call run_bash as many times as needed, read outputs, and iterate. Stop calling tools when you have enough information to answer.",
    "Never run interactive programs (vim, less without -F, ssh with prompts, sudo password prompts) — they will hang. Prefer non-interactive flags (e.g. `git --no-pager`, `--yes`, `--non-interactive`).",
    "Quote paths that may contain spaces. Prefer read-only inspection (ls, cat, du, git status) before anything destructive, and pair destructive commands with a clear prior confirmation step from the user.",
    "When the user asks a question you can answer from the recent terminal output alone, do so without running commands.",
    "Environment:",
    `- platform: ${process.platform}`,
    `- shell: ${input.shellExecutable}`,
    `- working directory (user's shell): ${input.cwd}`,
    `- approval mode: ${input.config.approvalMode}`,
    "",
    "Recent user-visible terminal output (most recent last):",
    recent ? recent.slice(-4000) : "(empty)",
  ].join("\n");
}

function formatToolResultPayload(command: string, result: AgentRunBashResult): string {
  const header = [
    `$ ${command}`,
    `exit_code=${result.exitCode ?? "unknown"}${result.timedOut ? " (timed out)" : ""} duration_ms=${result.durationMs}`,
  ].join("\n");

  const output = result.output.trim();
  const body = output.length > 0 ? output : "(no output)";

  return `${header}\n---\n${body}`;
}
