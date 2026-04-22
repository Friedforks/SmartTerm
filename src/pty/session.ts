import * as pty from "node-pty";
import type { IPty } from "node-pty";
import type { ShellProfile } from "../config/schema.js";
import { stripAnsi } from "../utils/ansi.js";
import type { PtyExitEvent, PtyOutputEvent, PtySession, PtySessionMetadata, RunCommandOptions, RunCommandResult } from "./types.js";
import { resolveShellLaunch } from "./shell-launch.js";

export interface NodePtyLaunchOverride {
  executable: string;
  args: string[];
}

export interface NodePtySessionOptions {
  profile: ShellProfile;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  cols?: number;
  rows?: number;
  maxBufferChars?: number;
  launchOverride?: NodePtyLaunchOverride;
}

type OutputCallback = (event: PtyOutputEvent) => void;
type ExitCallback = (event: PtyExitEvent) => void;

export class NodePtySession implements PtySession {
  private ptyProcess: IPty | null = null;
  private readonly outputCallbacks = new Set<OutputCallback>();
  private readonly exitCallbacks = new Set<ExitCallback>();
  private outputBuffer = "";
  private readonly maxBufferChars: number;
  metadata: PtySessionMetadata | null = null;

  constructor(private readonly options: NodePtySessionOptions) {
    this.maxBufferChars = options.maxBufferChars ?? 200_000;
  }

  async start(): Promise<void> {
    if (this.ptyProcess) {
      return;
    }

    const cwd = this.options.cwd ?? process.cwd();
    const env = this.options.env ?? process.env;
    const override = this.options.launchOverride;
    const launch = override
      ? { executable: override.executable, args: override.args, cwd, env, profile: this.options.profile }
      : resolveShellLaunch(this.options.profile, cwd, env);

    this.ptyProcess = pty.spawn(launch.executable, launch.args, {
      name: "xterm-256color",
      cols: this.options.cols ?? process.stdout.columns ?? 120,
      rows: this.options.rows ?? process.stdout.rows ?? 30,
      cwd: launch.cwd,
      env: launch.env as Record<string, string>,
    });

    this.metadata = {
      shellExecutable: launch.executable,
      args: launch.args,
      cwd: launch.cwd,
      pid: this.ptyProcess.pid,
      startedAt: new Date(),
    };

    this.ptyProcess.onData((data) => {
      this.appendOutput(data);
      const event: PtyOutputEvent = { data, receivedAt: new Date() };
      for (const callback of this.outputCallbacks) {
        callback(event);
      }
    });

    this.ptyProcess.onExit((event) => {
      const exit: PtyExitEvent = {
        exitCode: event.exitCode,
        signal: event.signal,
      };

      for (const callback of this.exitCallbacks) {
        callback(exit);
      }
    });
  }

  write(input: string): void {
    this.requireProcess().write(input);
  }

  resize(cols: number, rows: number): void {
    this.requireProcess().resize(cols, rows);
  }

  kill(): void {
    this.ptyProcess?.kill();
    this.ptyProcess = null;
  }

  onOutput(callback: OutputCallback): () => void {
    this.outputCallbacks.add(callback);
    return () => this.outputCallbacks.delete(callback);
  }

  onExit(callback: ExitCallback): () => void {
    this.exitCallbacks.add(callback);
    return () => this.exitCallbacks.delete(callback);
  }

  getRecentOutput(maxChars = 20_000): string {
    return stripAnsi(this.outputBuffer.slice(-maxChars));
  }

  runCommand(command: string, options: RunCommandOptions = {}): Promise<RunCommandResult> {
    const startedAt = Date.now();
    const id = `cmd_${startedAt}_${Math.random().toString(36).slice(2)}`;
    const startMarker = `__AITERM_CMD_START_${id}__`;
    const endMarkerPrefix = `__AITERM_CMD_END_${id}__`;
    const maxOutputChars = options.maxOutputChars ?? 80_000;

    let aggregate = "";
    let resolved = false;
    let cleanup = (): void => {};

    const wrapped = `printf '\\n__AITERM_CMD_START_%s__\\n' '${id}'; { ${command}\n}; __aiterm_exit_code=$?; printf '\\n__AITERM_CMD_END_%s__:%s\\n' '${id}' "$__aiterm_exit_code"`;

    return new Promise<RunCommandResult>((resolve) => {
      const finish = (result: Omit<RunCommandResult, "command" | "durationMs">): void => {
        if (resolved) {
          return;
        }

        resolved = true;
        cleanup();
        resolve({
          command,
          durationMs: Date.now() - startedAt,
          ...result,
        });
      };

      const timeout = setTimeout(() => {
        this.write("\u0003");
        finish({
          rawOutput: extractBetweenMarkers(aggregate, startMarker, endMarkerPrefix).rawOutput,
          cleanOutput: truncate(stripAnsi(extractBetweenMarkers(aggregate, startMarker, endMarkerPrefix).rawOutput), maxOutputChars),
          exitCode: null,
          timedOut: true,
        });
      }, options.timeoutMs ?? 30_000);

      cleanup = this.onOutput((event) => {
        aggregate += event.data;
        const parsed = extractBetweenMarkers(aggregate, startMarker, endMarkerPrefix);

        if (!parsed.done) {
          return;
        }

        clearTimeout(timeout);
        finish({
          rawOutput: truncate(parsed.rawOutput, maxOutputChars),
          cleanOutput: truncate(stripAnsi(parsed.rawOutput).trim(), maxOutputChars),
          exitCode: parsed.exitCode,
          timedOut: false,
        });
      });

      this.write(`${wrapped}\n`);
    });
  }

  private appendOutput(data: string): void {
    this.outputBuffer += data;

    if (this.outputBuffer.length > this.maxBufferChars) {
      this.outputBuffer = this.outputBuffer.slice(-this.maxBufferChars);
    }
  }

  private requireProcess(): IPty {
    if (!this.ptyProcess) {
      throw new Error("PTY session has not been started");
    }

    return this.ptyProcess;
  }
}

interface MarkerParseResult {
  done: boolean;
  rawOutput: string;
  exitCode: number | null;
}

function extractBetweenMarkers(input: string, startMarker: string, endMarkerPrefix: string): MarkerParseResult {
  const startIndex = input.indexOf(startMarker);

  if (startIndex === -1) {
    return { done: false, rawOutput: "", exitCode: null };
  }

  const outputStart = startIndex + startMarker.length;
  const afterStart = input.slice(outputStart);
  const endIndex = afterStart.indexOf(endMarkerPrefix);

  if (endIndex === -1) {
    return {
      done: false,
      rawOutput: afterStart,
      exitCode: null,
    };
  }

  const rawOutput = afterStart.slice(0, endIndex);
  const afterEnd = afterStart.slice(endIndex + endMarkerPrefix.length);
  const exitMatch = afterEnd.match(/:(\d+)/);

  return {
    done: true,
    rawOutput,
    exitCode: exitMatch ? Number(exitMatch[1]) : null,
  };
}

function truncate(input: string, maxChars: number): string {
  if (input.length <= maxChars) {
    return input;
  }

  return `${input.slice(0, maxChars)}\n...[truncated]`;
}
