import { describe, expect, it } from "vitest";
import { stripAnsi } from "../../src/utils/ansi.js";

describe("stripAnsi", () => {
  it("removes common color escape sequences", () => {
    expect(stripAnsi("\u001b[31mred\u001b[0m")).toBe("red");
  });
});

