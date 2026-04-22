import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { appConfigSchema, defaultConfig, partialAppConfigSchema, type AppConfig, type PartialAppConfig } from "./schema.js";

export interface ConfigPaths {
  homeConfigPath: string;
  secretsPath: string;
  workspaceConfigPath: string;
}

export interface LoadedConfig {
  config: AppConfig;
  paths: ConfigPaths;
  loadedFiles: string[];
  warnings: string[];
}

export class ConfigError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "ConfigError";
  }
}

export function getConfigPaths(cwd = process.cwd(), aitermHome = defaultAitermHome()): ConfigPaths {
  return {
    homeConfigPath: path.join(aitermHome, "config.json"),
    secretsPath: path.join(aitermHome, "secrets.json"),
    workspaceConfigPath: path.join(cwd, ".aiterm.json"),
  };
}

export function loadConfig(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): LoadedConfig {
  const paths = getConfigPaths(cwd, env.AITERM_HOME ?? defaultAitermHome());
  const warnings: string[] = [];
  const loadedFiles: string[] = [];
  const layers: PartialAppConfig[] = [];

  for (const filePath of [paths.homeConfigPath, paths.workspaceConfigPath]) {
    if (!existsSync(filePath)) {
      continue;
    }

    const parsed = readConfigFile(filePath);
    layers.push(parsed);
    loadedFiles.push(filePath);
  }

  layers.push(readEnvConfig(env));

  const merged = layers.reduce<PartialAppConfig>((acc, layer) => ({ ...acc, ...layer }), {});
  const parsed = appConfigSchema.safeParse({ ...defaultConfig, ...merged });

  if (!parsed.success) {
    throw new ConfigError(formatZodError("Invalid AiTerm configuration", parsed.error), parsed.error);
  }

  return {
    config: parsed.data,
    paths,
    loadedFiles,
    warnings,
  };
}

export async function initConfig(cwd = process.cwd(), aitermHome = defaultAitermHome()): Promise<string> {
  const { homeConfigPath } = getConfigPaths(cwd, aitermHome);

  if (existsSync(homeConfigPath)) {
    return homeConfigPath;
  }

  await mkdir(path.dirname(homeConfigPath), { recursive: true, mode: 0o700 });
  writeFileSync(homeConfigPath, `${JSON.stringify(defaultConfig, null, 2)}\n`, { mode: 0o600 });
  return homeConfigPath;
}

export async function saveHomeConfig(config: AppConfig, cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const paths = getConfigPaths(cwd, env.AITERM_HOME ?? defaultAitermHome());
  const parsed = appConfigSchema.parse(config);
  await mkdir(path.dirname(paths.homeConfigPath), { recursive: true, mode: 0o700 });
  writeFileSync(paths.homeConfigPath, `${JSON.stringify(parsed, null, 2)}\n`, { mode: 0o600 });
  return paths.homeConfigPath;
}

export interface ProviderSecrets {
  openai?: string;
  anthropic?: string;
}

export function loadSecrets(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): ProviderSecrets {
  const { secretsPath } = getConfigPaths(cwd, env.AITERM_HOME ?? defaultAitermHome());

  if (!existsSync(secretsPath)) {
    return {};
  }

  try {
    const raw = readFileSync(secretsPath, "utf8");
    const json = JSON.parse(raw) as Record<string, unknown>;

    return {
      openai: typeof json.openai === "string" ? json.openai : undefined,
      anthropic: typeof json.anthropic === "string" ? json.anthropic : undefined,
    };
  } catch (error) {
    throw new ConfigError(`Unable to read secrets file ${secretsPath}: ${String(error)}`, error);
  }
}

export async function saveSecrets(secrets: ProviderSecrets, cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const { secretsPath } = getConfigPaths(cwd, env.AITERM_HOME ?? defaultAitermHome());
  await mkdir(path.dirname(secretsPath), { recursive: true, mode: 0o700 });
  writeFileSync(secretsPath, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
  return secretsPath;
}

export function hasProviderKey(provider: AppConfig["defaultProvider"], env: NodeJS.ProcessEnv = process.env): boolean {
  if (provider === "openai") {
    return Boolean(env.OPENAI_API_KEY);
  }

  return Boolean(env.ANTHROPIC_API_KEY);
}

export function providerKeyStatus(env: NodeJS.ProcessEnv = process.env): Record<"openai" | "anthropic", boolean> {
  return {
    openai: Boolean(env.OPENAI_API_KEY),
    anthropic: Boolean(env.ANTHROPIC_API_KEY),
  };
}

function readConfigFile(filePath: string): PartialAppConfig {
  try {
    const raw = readFileSync(filePath, "utf8");
    const json: unknown = JSON.parse(raw);
    const parsed = partialAppConfigSchema.safeParse(json);

    if (!parsed.success) {
      throw new ConfigError(formatZodError(`Invalid config file: ${filePath}`, parsed.error), parsed.error);
    }

    return parsed.data;
  } catch (error) {
    if (error instanceof ConfigError) {
      throw error;
    }

    throw new ConfigError(`Unable to read config file ${filePath}: ${String(error)}`, error);
  }
}

function readEnvConfig(env: NodeJS.ProcessEnv): PartialAppConfig {
  const result: PartialAppConfig = {};

  if (env.AITERM_PROVIDER === "openai" || env.AITERM_PROVIDER === "anthropic") {
    result.defaultProvider = env.AITERM_PROVIDER;
  }

  if (env.AITERM_MODEL) {
    result.defaultModel = env.AITERM_MODEL;
  }

  if (env.AITERM_APPROVAL_MODE) {
    const parsed = appConfigSchema.shape.approvalMode.safeParse(env.AITERM_APPROVAL_MODE);
    if (parsed.success) {
      result.approvalMode = parsed.data;
    }
  }

  if (env.AITERM_SHELL_PROFILE) {
    const parsed = appConfigSchema.shape.shellProfile.safeParse(env.AITERM_SHELL_PROFILE);
    if (parsed.success) {
      result.shellProfile = parsed.data;
    }
  }

  if (env.AITERM_WORKSPACE_ROOT) {
    result.workspaceRoot = env.AITERM_WORKSPACE_ROOT;
  }

  return result;
}

function formatZodError(message: string, error: z.ZodError): string {
  const details = error.issues.map((issue) => {
    const location = issue.path.length > 0 ? issue.path.join(".") : "root";
    return `  - ${location}: ${issue.message}`;
  });

  return [message, ...details].join("\n");
}

function defaultAitermHome(): string {
  return path.join(homedir(), ".aiterm");
}
