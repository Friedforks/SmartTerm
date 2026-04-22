export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LoggerOptions {
  debug?: boolean;
}

export interface StructuredLog {
  level: LogLevel;
  message: string;
  data?: unknown;
  timestamp: string;
}

export class Logger {
  constructor(private readonly options: LoggerOptions = {}) {}

  debug(message: string, data?: unknown): void {
    if (!this.options.debug) {
      return;
    }

    this.write("debug", message, data);
  }

  info(message: string, data?: unknown): void {
    this.write("info", message, data);
  }

  warn(message: string, data?: unknown): void {
    this.write("warn", message, data);
  }

  error(message: string, data?: unknown): void {
    this.write("error", message, data);
  }

  private write(level: LogLevel, message: string, data?: unknown): void {
    const record: StructuredLog = {
      level,
      message,
      data,
      timestamp: new Date().toISOString(),
    };

    if (level === "debug") {
      console.error(JSON.stringify(record));
      return;
    }

    const prefix = level === "info" ? "" : `${level.toUpperCase()}: `;
    const suffix = data === undefined ? "" : ` ${formatData(data)}`;
    const output = `${prefix}${message}${suffix}`;

    if (level === "error") {
      console.error(output);
    } else {
      console.log(output);
    }
  }
}

export function createLogger(options: LoggerOptions = {}): Logger {
  return new Logger(options);
}

function formatData(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }

  return JSON.stringify(data);
}

