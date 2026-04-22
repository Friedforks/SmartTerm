import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ConfigError, initConfig, loadConfig, loadSecrets, providerKeyStatus, saveHomeConfig, saveSecrets } from "../../src/config/load.js";
import { defaultConfig } from "../../src/config/schema.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("loadConfig", () => {
  it("loads defaults when no config files exist", () => {
    const cwd = makeTempDir();
    const loaded = loadConfig(cwd, testEnv());

    expect(loaded.config.defaultProvider).toBe("openai");
    expect(loaded.config.approvalMode).toBe("ask");
    expect(loaded.loadedFiles).toEqual([]);
  });

  it("lets environment variables override workspace config", () => {
    const cwd = makeTempDir();
    writeFileSync(
      path.join(cwd, ".aiterm.json"),
      JSON.stringify({
        defaultProvider: "anthropic",
        defaultModel: "claude-test",
        approvalMode: "balanced",
      }),
    );

    const loaded = loadConfig(cwd, {
      ...testEnv(),
      AITERM_PROVIDER: "openai",
      AITERM_MODEL: "gpt-test",
    });

    expect(loaded.config.defaultProvider).toBe("openai");
    expect(loaded.config.defaultModel).toBe("gpt-test");
    expect(loaded.config.approvalMode).toBe("balanced");
  });

  it("throws a useful error for invalid workspace config", () => {
    const cwd = makeTempDir();
    writeFileSync(path.join(cwd, ".aiterm.json"), JSON.stringify({ approvalMode: "yolo" }));

    expect(() => loadConfig(cwd, testEnv())).toThrow(ConfigError);
    expect(() => loadConfig(cwd, testEnv())).toThrow("approvalMode");
  });
});

describe("initConfig", () => {
  it("creates a home config file path", async () => {
    const cwd = makeTempDir();
    const aitermHome = path.join(makeTempDir(), ".aiterm");
    const filePath = await initConfig(cwd, aitermHome);

    expect(filePath).toContain(".aiterm/config.json");
  });
});

describe("providerKeyStatus", () => {
  it("reports provider keys from env", () => {
    expect(providerKeyStatus({ OPENAI_API_KEY: "x" })).toEqual({
      openai: true,
      anthropic: false,
    });
  });
});

describe("persistence", () => {
  it("saves home config under AITERM_HOME", async () => {
    const cwd = makeTempDir();
    const env = testEnv();
    const filePath = await saveHomeConfig(
      {
        ...defaultConfig,
        defaultProvider: "anthropic",
        defaultModel: "claude-test",
        approvalMode: "balanced",
      },
      cwd,
      env,
    );

    const raw = JSON.parse(readFileSync(filePath, "utf8")) as Record<string, unknown>;
    expect(raw.defaultProvider).toBe("anthropic");
    expect(raw.defaultModel).toBe("claude-test");
    expect(raw.approvalMode).toBe("balanced");
  });

  it("saves and loads provider secrets under AITERM_HOME", async () => {
    const cwd = makeTempDir();
    const env = testEnv();

    await saveSecrets({ openai: "openai-secret", anthropic: "anthropic-secret" }, cwd, env);

    expect(loadSecrets(cwd, env)).toEqual({
      openai: "openai-secret",
      anthropic: "anthropic-secret",
    });
  });
});

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "aiterm-test-"));
  tempDirs.push(dir);
  return dir;
}

function testEnv(): NodeJS.ProcessEnv {
  return {
    AITERM_HOME: path.join(makeTempDir(), ".aiterm"),
  };
}
