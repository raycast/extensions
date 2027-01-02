import fs from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGramCliPath } from "./gram";

describe("getGramCliPath", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("prefers the installed CLI over app bundle paths", () => {
    vi.spyOn(fs, "existsSync").mockImplementation((target) => target === "/usr/local/bin/gram");
    expect(getGramCliPath("Gram", "/Users/test/Applications/Gram.app")).toBe("/usr/local/bin/gram");
  });

  it("falls back to the detected app bundle CLI before /Applications", () => {
    const customCli = "/Users/test/Applications/Gram.app/Contents/MacOS/cli";
    vi.spyOn(fs, "existsSync").mockImplementation((target) => target === customCli);
    expect(getGramCliPath("Gram", "/Users/test/Applications/Gram.app")).toBe(customCli);
  });

  it("falls back to the default /Applications bundle CLI", () => {
    const defaultCli = "/Applications/Gram.app/Contents/MacOS/cli";
    vi.spyOn(fs, "existsSync").mockImplementation((target) => target === defaultCli);
    expect(getGramCliPath("Gram")).toBe(defaultCli);
  });

  it("returns null when no CLI binary exists", () => {
    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    expect(getGramCliPath("Gram", "/Users/test/Applications/Gram.app")).toBe(null);
  });
});
