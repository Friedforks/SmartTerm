import { describe, expect, it } from "vitest";
import { resolveShellLaunch } from "../../src/pty/shell-launch.js";

describe("resolveShellLaunch", () => {
  it("uses zsh login-interactive args on macOS/Linux when requested", () => {
    const launch = resolveShellLaunch("zsh", "/tmp", {});

    expect(launch.executable).toContain("zsh");
    expect(launch.args).toEqual(["-il"]);
    expect(launch.cwd).toBe("/tmp");
  });

  it("uses SHELL for auto profile on POSIX platforms", () => {
    const launch = resolveShellLaunch("auto", "/tmp", { SHELL: "/bin/bash" });

    expect(launch.executable).toBe("/bin/bash");
    expect(launch.args).toEqual(["-il"]);
  });
});

