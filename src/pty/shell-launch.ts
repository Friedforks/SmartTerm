import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { ShellProfile } from "../config/schema.js";

export interface ShellLaunchConfig {
  executable: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  profile: ShellProfile;
}

export function resolveShellLaunch(profile: ShellProfile, cwd = process.cwd(), env = process.env): ShellLaunchConfig {
  if (process.platform === "win32") {
    return resolveWindowsShell(profile, cwd, env);
  }

  return resolvePosixShell(profile, cwd, env);
}

function resolvePosixShell(profile: ShellProfile, cwd: string, env: NodeJS.ProcessEnv): ShellLaunchConfig {
  const executable = choosePosixExecutable(profile, env);
  const basename = executable.split("/").at(-1) ?? executable;
  const args = basename.includes("zsh") || basename.includes("bash") ? ["-il"] : [];

  return {
    executable,
    args,
    cwd,
    env,
    profile,
  };
}

function choosePosixExecutable(profile: ShellProfile, env: NodeJS.ProcessEnv): string {
  if (profile === "zsh") {
    return firstExisting(["/bin/zsh", "/usr/bin/zsh"]) ?? "zsh";
  }

  if (profile === "bash") {
    return firstExisting(["/bin/bash", "/usr/bin/bash"]) ?? "bash";
  }

  if (profile === "wsl-zsh" || profile === "pwsh") {
    return env.SHELL ?? firstExisting(["/bin/zsh", "/usr/bin/zsh", "/bin/bash", "/usr/bin/bash"]) ?? "sh";
  }

  return env.SHELL ?? firstExisting(["/bin/zsh", "/usr/bin/zsh", "/bin/bash", "/usr/bin/bash"]) ?? "sh";
}

function resolveWindowsShell(profile: ShellProfile, cwd: string, env: NodeJS.ProcessEnv): ShellLaunchConfig {
  if (profile === "wsl-zsh") {
    return {
      executable: "wsl.exe",
      args: ["-e", "zsh", "-il"],
      cwd,
      env,
      profile,
    };
  }

  const executable = commandExistsOnPath("pwsh.exe", env) ? "pwsh.exe" : "powershell.exe";

  return {
    executable,
    args: ["-NoLogo"],
    cwd,
    env,
    profile,
  };
}

function firstExisting(paths: string[]): string | null {
  return paths.find((candidate) => existsSync(candidate)) ?? null;
}

function commandExistsOnPath(command: string, env: NodeJS.ProcessEnv): boolean {
  const pathValue = env.Path ?? env.PATH;

  if (!pathValue) {
    return false;
  }

  return pathValue.split(delimiter).some((segment) => existsSync(join(segment, command)));
}

