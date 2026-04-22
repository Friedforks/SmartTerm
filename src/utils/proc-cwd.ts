import { execFile } from "node:child_process";
import { readlink } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function getProcessCwd(pid: number): Promise<string | null> {
  if (!Number.isFinite(pid) || pid <= 0) {
    return null;
  }

  try {
    if (process.platform === "linux") {
      return await readlink(`/proc/${pid}/cwd`);
    }

    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], {
        timeout: 2000,
      });
      return parseLsofCwd(stdout);
    }
  } catch {
    return null;
  }

  return null;
}

function parseLsofCwd(stdout: string): string | null {
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith("n") && line.length > 1) {
      return line.slice(1).trim() || null;
    }
  }
  return null;
}
