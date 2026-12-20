// tests/transcript-core.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TranscriptTools, extractTranscriptWith } from "../src/lib/transcript-core";

const FAKE = path.resolve("tests/fixtures/fake-captions.mjs");
let tools: TranscriptTools;

beforeEach(() => {
  tools = {
    ytdlPath: FAKE,
    // Only checked for existence: the fake never calls it.
    ffmpegPath: FAKE,
    denoPath: path.join(os.tmpdir(), "no-such-deno"),
    forceIpv4: false,
    idleMs: 10_000,
    scratchRoot: fs.mkdtempSync(path.join(os.tmpdir(), "transcript-scratch-")),
  };
});
afterEach(() => {
  delete process.env.FAKE_INFO;
});

describe("extractTranscriptWith", () => {
  it("returns the transcript and a safe title", async () => {
    const out = await extractTranscriptWith(tools, "https://example.com/v", "en");
    expect(out.transcript).toContain("hello world");
    expect(out.title).toBe("AB Talk");
  });
  it("reports the tool's pid for the metadata probe and for the caption download", async () => {
    const pids: number[] = [];
    await extractTranscriptWith(tools, "https://example.com/v", "en", { onSpawn: (pid) => pids.push(pid) });
    expect(pids).toHaveLength(2);
    expect(new Set(pids).size).toBe(2);
  });
  it("leaves nothing in the scratch folder", async () => {
    await extractTranscriptWith(tools, "https://example.com/v", "en");
    expect(fs.readdirSync(tools.scratchRoot)).toEqual([]);
  });
  it("says there are no captions when none match", async () => {
    // No spoken language: a video spoken in English would fall back to its English captions.
    process.env.FAKE_INFO = '{"id":"abc","title":"A/B: Talk","subtitles":{"en":[{}]}}';
    await expect(extractTranscriptWith(tools, "https://example.com/v", "de")).rejects.toMatchObject({
      name: "NoTranscriptError",
      reason: "language",
    });
  });
});
