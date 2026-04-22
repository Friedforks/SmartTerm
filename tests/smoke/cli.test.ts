import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { describe, expect, it } from "vitest";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("CLI smoke tests", () => {
  it("prints doctor diagnostics through the TypeScript dev command", () => {
    const output = execFileSync("npx", ["tsx", "src/index.ts", "doctor"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        AITERM_HOME: tempAitermHome(),
        AITERM_PROVIDER: "openai",
        AITERM_MODEL: "gpt-test",
      },
    });

    expect(output).toContain("AiTerm doctor");
    expect(output).toContain("Default provider: openai");
    expect(output).toContain("Default model: gpt-test");
  });

  it("starts a PTY shell and accepts piped input", () => {
    const output = execFileSync("npx", ["tsx", "src/index.ts", "start"], {
      cwd: process.cwd(),
      encoding: "utf8",
      input: "echo AITERM_SMOKE\nexit\n",
      env: {
        ...process.env,
        AITERM_HOME: tempAitermHome(),
      },
    });

    expect(output).toContain("AiTerm shell session started");
    expect(output).toContain("AITERM_SMOKE");
  });
});

function tempAitermHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "aiterm-smoke-"));
  tempDirs.push(dir);
  return path.join(dir, ".aiterm");
}
