export interface PtySessionMetadata {
  shellExecutable: string;
  args: string[];
  cwd: string;
  pid?: number;
  startedAt: Date;
}

export interface PtyOutputEvent {
  data: string;
  receivedAt: Date;
}

export interface PtyExitEvent {
  exitCode: number | null;
  signal?: number;
}

export interface RunCommandOptions {
  timeoutMs?: number;
  maxOutputChars?: number;
}

export interface RunCommandResult {
  command: string;
  rawOutput: string;
  cleanOutput: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
}

export interface PtySession {
  readonly metadata: PtySessionMetadata | null;
  start(): Promise<void>;
  write(input: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  onOutput(callback: (event: PtyOutputEvent) => void): () => void;
  onExit(callback: (event: PtyExitEvent) => void): () => void;
  getRecentOutput(maxChars?: number): string;
  runCommand(command: string, options?: RunCommandOptions): Promise<RunCommandResult>;
}
