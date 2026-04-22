import type { SshProfile } from "../config/schema.js";

export interface SshLaunch {
  executable: string;
  args: string[];
  description: string;
}

export function buildSshLaunch(profile: SshProfile): SshLaunch {
  const args: string[] = ["-t"];

  if (profile.port) {
    args.push("-p", String(profile.port));
  }

  if (profile.identityFile) {
    args.push("-i", profile.identityFile);
  }

  if (profile.extraArgs && profile.extraArgs.length > 0) {
    args.push(...profile.extraArgs);
  }

  const target = profile.user ? `${profile.user}@${profile.host}` : profile.host;
  args.push(target);

  if (profile.startupCommand && profile.startupCommand.trim()) {
    args.push(profile.startupCommand.trim());
  }

  const description = profile.user
    ? `ssh ${profile.user}@${profile.host}${profile.port ? `:${profile.port}` : ""}`
    : `ssh ${profile.host}${profile.port ? `:${profile.port}` : ""}`;

  return {
    executable: "ssh",
    args,
    description,
  };
}
