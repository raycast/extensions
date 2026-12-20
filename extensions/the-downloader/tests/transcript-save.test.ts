// tests/transcript-save.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { saveTranscript } from "../src/lib/transcript-save";
import { sanitizeVideoTitle } from "../src/lib/video-title";

let dir: string;
beforeEach(() => {
  // A folder inside a fresh parent, so a file that escapes it would show up beside it.
  dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "transcript-save-")), "out");
  fs.mkdirSync(path.join(dir, "sub"), { recursive: true });
});

describe("saveTranscript", () => {
  it("writes the transcript under the title", () => {
    const file = saveTranscript(dir, "My Talk", "hello");
    expect(file).toBe(path.join(dir, "My Talk.txt"));
    expect(fs.readFileSync(file, "utf8")).toBe("hello");
  });
  it("numbers a second transcript of the same title", () => {
    saveTranscript(dir, "My Talk", "a");
    expect(saveTranscript(dir, "My Talk", "b")).toBe(path.join(dir, "My Talk (2).txt"));
  });
  it.each(["../../escape", "a/../../b", "sub/dir"])("refuses a title that leaves the folder: %s", (title) => {
    expect(() => saveTranscript(dir, title, "x")).toThrow("Refusing to write the transcript outside the chosen folder.");
    expect(fs.readdirSync(path.dirname(dir)).filter((n) => n.endsWith(".txt"))).toEqual([]);
  });
  it.each(["../../x", "a/b", "...", "x".repeat(300)])("a sanitized hostile title stays inside the folder: %s", (raw) => {
    const file = saveTranscript(dir, sanitizeVideoTitle(raw), "x");
    expect(path.dirname(file)).toBe(dir);
  });
});
