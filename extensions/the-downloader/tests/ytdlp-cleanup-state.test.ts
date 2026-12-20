// tests/ytdlp-cleanup-state.test.ts
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CleanupState, cleanUpRun, restoreShieldedImages, runVideoDownload } from "../src/lib/ytdlp";

const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "ytdlp-"));
afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

describe("runVideoDownload reporting", () => {
  it("reports the child's pid and the files it is writing", async () => {
    const out = dir();
    const part = path.join(out, "Clip (abc).f137.mp4");
    process.env.FAKE_STDOUT = [
      `[download] Destination: ${part}`,
      `[Merger] Merging formats into "${path.join(out, "Clip (abc).mp4")}"`,
      `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (abc).mp4")}`,
    ].join("\n");
    const pids: number[] = [];
    const states: CleanupState[] = [];
    const result = await runVideoDownload(
      FAKE,
      {
        url: "https://e.com/v",
        format: "best#mp4",
        outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
        ffmpegPath: "ffmpeg",
        onSpawn: (pid) => pids.push(pid),
        onCleanupState: (s) => states.push(structuredClone(s)),
      },
      () => undefined,
    );
    expect(result.filePath).toBe(path.join(out, "Clip (abc).mp4"));
    expect(pids).toHaveLength(1);
    // The last report is the empty one the runner sends once the run is over; the one before is the run's own.
    expect(states.at(-2)!.destinations).toEqual([part]);
    expect(states.at(-2)!.mergeTargets).toEqual([path.join(out, "Clip (abc).mp4")]);
    expect(states.at(-1)).toEqual({ destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] });
  });
  it("stops listing a finished video's captions, and survives listeners that throw", async () => {
    const out = dir();
    const captions = path.join(out, "Clip (abc).en.srt");
    process.env.FAKE_STDOUT = [
      `[download] Destination: ${captions}`,
      `[download] Destination: ${path.join(out, "Clip (abc).mp4")}`,
      `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (abc).mp4")}`,
    ].join("\n");
    const states: CleanupState[] = [];
    const result = await runVideoDownload(
      FAKE,
      {
        url: "https://e.com/v",
        format: "best#mp4",
        outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
        ffmpegPath: "ffmpeg",
        onSpawn: () => {
          throw new Error("listener");
        },
        onCleanupState: (s) => {
          states.push(s);
          throw new Error("listener");
        },
      },
      () => undefined,
    );
    expect(result.filePath).toBe(path.join(out, "Clip (abc).mp4"));
    expect(states.map((s) => s.extras)).toEqual([[captions], [captions], [], []]);
  });
});

describe("cleanUpRun", () => {
  it("removes a run's partial files and leaves finished ones", () => {
    const out = dir();
    const stream = path.join(out, "Clip (abc).f137.mp4");
    for (const f of [
      `${stream}.part`,
      `${stream}.ytdl`,
      stream,
      path.join(out, "Clip (abc).temp.mp4"),
      path.join(out, "Other (x).mp4"),
    ])
      fs.writeFileSync(f, "x");
    cleanUpRun({
      destinations: [stream],
      mergeTargets: [path.join(out, "Clip (abc).mp4")],
      extras: [],
      touched: [],
      shield: [],
    });
    expect(fs.readdirSync(out)).toEqual(["Other (x).mp4"]);
  });
  it("puts a shielded picture back when the run took its name", () => {
    const out = dir();
    const file = path.join(out, "Clip (abc).webp");
    const keep = path.join(out, ".k-0.keep");
    fs.writeFileSync(keep, "original");
    restoreShieldedImages([{ file, keep, size: 8, mtimeMs: 1 }], [file]);
    expect(fs.readFileSync(file, "utf8")).toBe("original");
    expect(fs.existsSync(keep)).toBe(false);
  });
});
