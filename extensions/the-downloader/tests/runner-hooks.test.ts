// tests/runner-hooks.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runGalleryDownload } from "../src/lib/gallerydl";
import { runMonolithSave } from "../src/lib/monolith";
import { runThumbnailDownload } from "../src/lib/ytdlp";

// Exits 0 without output when no FAKE_* variable is set.
const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "runner-hooks-"));
const expectOnePid = (pids: number[]) => {
  expect(pids).toHaveLength(1);
  expect(Number.isInteger(pids[0]) && pids[0] > 0).toBe(true);
};

describe("runner onSpawn", () => {
  it("gallery-dl reports its pid once", async () => {
    const pids: number[] = [];
    await runGalleryDownload(
      FAKE,
      { url: "https://example.com/g", destination: tempDir(), onSpawn: (pid) => pids.push(pid) },
      () => {},
    );
    expectOnePid(pids);
  });
  it("monolith reports its pid once", async () => {
    const pids: number[] = [];
    await runMonolithSave(FAKE, {
      url: "https://example.com/p",
      outputPath: path.join(tempDir(), "page.html"),
      noJavaScript: false,
      onSpawn: (pid) => pids.push(pid),
    });
    expectOnePid(pids);
  });
  it("the thumbnail download reports its pid once", async () => {
    const pids: number[] = [];
    await runThumbnailDownload(FAKE, {
      url: "https://example.com/v",
      outputTemplate: path.join(tempDir(), "%(title)s.%(ext)s"),
      onSpawn: (pid) => pids.push(pid),
    });
    expectOnePid(pids);
  });
});
