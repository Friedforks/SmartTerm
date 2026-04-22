import { z } from "zod";

export const providerSchema = z.enum(["openai", "anthropic"]);
export const approvalModeSchema = z.enum(["ask", "balanced", "full-auto", "locked"]);
export const shellProfileSchema = z.enum(["auto", "zsh", "bash", "pwsh", "wsl-zsh"]);

export const sshProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  host: z.string().min(1),
  user: z.string().min(1).optional(),
  port: z.number().int().positive().max(65535).optional(),
  identityFile: z.string().min(1).optional(),
  password: z.string().optional(),
  extraArgs: z.array(z.string()).optional(),
  startupCommand: z.string().optional(),
});

export type SshProfile = z.infer<typeof sshProfileSchema>;

export const appConfigSchema = z.object({
  defaultProvider: providerSchema.default("openai"),
  defaultModel: z.string().min(1).default("gpt-4.1-mini"),
  approvalMode: approvalModeSchema.default("ask"),
  shellProfile: shellProfileSchema.default("auto"),
  workspaceRoot: z.string().min(1).nullable().default(null),
  envKeySources: z.array(z.string().min(1)).default(["OPENAI_API_KEY", "ANTHROPIC_API_KEY"]),
  sshProfiles: z.array(sshProfileSchema).default([]),
});

export const partialAppConfigSchema = appConfigSchema.partial();

export type ProviderName = z.infer<typeof providerSchema>;
export type ApprovalMode = z.infer<typeof approvalModeSchema>;
export type ShellProfile = z.infer<typeof shellProfileSchema>;
export type AppConfig = z.infer<typeof appConfigSchema>;
export type PartialAppConfig = z.infer<typeof partialAppConfigSchema>;

export const defaultConfig: AppConfig = appConfigSchema.parse({});

