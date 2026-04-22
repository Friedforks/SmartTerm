import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export interface OsInfo {
  platform: NodeJS.Platform;
  arch: string;
  release: string;
  nodeVersion: string;
  homeDir: string;
}

export interface ShellDetection {
  shell: string | null;
  source: "env" | "platform-default" | "unknown";
}

export function getOsInfo(): OsInfo {
  return {
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    nodeVersion: process.version,
    homeDir: os.homedir(),
  };
}

export function detectShell(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): ShellDetection {
  if (env.SHELL) {
    return { shell: env.SHELL, source: "env" };
  }

  if (platform === "win32") {
    return { shell: "pwsh.exe", source: "platform-default" };
  }

  for (const candidate of ["/bin/zsh", "/usr/bin/zsh", "/bin/bash", "/usr/bin/bash"]) {
    if (existsSync(candidate)) {
      return { shell: candidate, source: "platform-default" };
    }
  }

  return { shell: null, source: "unknown" };
}

export function abbreviateHome(filePath: string): string {
  const home = os.homedir();
  const relative = path.relative(home, filePath);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return filePath;
  }

  return path.join("~", relative);
}

