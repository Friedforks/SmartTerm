import type { AppConfig, ProviderName, ShellProfile } from "./schema.js";

export interface RuntimeProfile {
  provider: ProviderName;
  model: string;
  shellProfile: ShellProfile;
}

export function getRuntimeProfile(config: AppConfig): RuntimeProfile {
  return {
    provider: config.defaultProvider,
    model: config.defaultModel,
    shellProfile: config.shellProfile,
  };
}

export function describeShellProfile(profile: ShellProfile): string {
  switch (profile) {
    case "auto":
      return "Auto-detect the user's default shell";
    case "zsh":
      return "zsh interactive login shell";
    case "bash":
      return "bash interactive login shell";
    case "pwsh":
      return "PowerShell";
    case "wsl-zsh":
      return "zsh inside WSL";
  }
}

export function listProfiles(config: AppConfig): RuntimeProfile[] {
  return [
    getRuntimeProfile(config),
    { provider: "openai", model: config.defaultModel, shellProfile: config.shellProfile },
    { provider: "anthropic", model: "claude-3-5-sonnet-latest", shellProfile: config.shellProfile },
  ];
}

