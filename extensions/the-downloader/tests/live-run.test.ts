// tests/live-run.test.ts
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CleanupState, VideoDownloadArgs, runVideoDownload } from "../src/lib/ytdlp";
import { AbortError, runWithWatchdog } from "../src/lib/run";
import { PROGRESS_TAG, YtdlpEvent } from "../src/lib/progress";

const FAKE = path.resolve("tests/fixtures/fake-live-ytdlp.mjs");
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "live-"));
afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

const STATS = "frame=  {n}0 fps= 15 q=-1.0 size=     {n}00KiB time=00:00:{nn}.00 bitrate= 104.8kbits/s speed=1.0x";

function setup(o: { stdout?: string[]; stderr?: string[]; touch?: string[] } = {}) {
  if (o.stdout) process.env.FAKE_STDOUT = o.stdout.join("\n");
  if (o.stderr) process.env.FAKE_STDERR = o.stderr.join("\n");
  if (o.touch) process.env.FAKE_TOUCH = JSON.stringify(o.touch);
}

function args(out: string, extra: Partial<VideoDownloadArgs> = {}): VideoDownloadArgs {
  return {
    url: "https://www.youtube.com/@NASA/live",
    format: "worst#mp4",
    outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
    ffmpegPath: "ffmpeg",
    live: {},
    ...extra,
  };
}

/** A from-now recording: ffmpeg writes `.part`, and on SIGINT yt-dlp renames it and prints the final path. */
function fromNow(out: string) {
  const file = path.join(out, "ISS (abc).mp4");
  setup({ stdout: [`[download] Destination: ${file}`], touch: [`${file}.part`] });
  process.env.FAKE_TICK = STATS;
  process.env.FAKE_INT_RENAME = JSON.stringify([`${file}.part`, file]);
  process.env.FAKE_INT_STDOUT = `THE-DOWNLOADER-FILEPATH:${file}`;
  return file;
}

describe("runVideoDownload, live", () => {
  it("records from now, reports ffmpeg's statistics, and saves on a finish", async () => {
    const out = dir();
    const file = fromNow(out);
    process.env.FAKE_TICKS = "200";
    process.env.FAKE_TICK_MS = "30";
    const finish = new AbortController();
    const events: YtdlpEvent[] = [];
    const states: CleanupState[] = [];
    const percents: number[] = [];
    const result = await runVideoDownload(
      FAKE,
      args(out, { finishSignal: finish.signal, onCleanupState: (s) => states.push(structuredClone(s)) }),
      (p) => percents.push(p),
      (e) => {
        events.push(e);
        if (e.type === "recording" && (e.seconds ?? 0) >= 3) finish.abort();
      },
    );
    expect(result.filePath).toBe(file);
    expect(result.files).toEqual([file]);
    expect(result.failure).toBeUndefined();
    expect(result.live?.endedBy).toBe("finish");
    expect(result.live?.leftovers).toEqual([]);
    expect(result.live?.seconds).toBeGreaterThanOrEqual(3);
    expect(result.live?.bytes).toBeGreaterThan(0);
    const recording = events.filter((e) => e.type === "recording");
    expect(recording.length).toBeGreaterThanOrEqual(3);
    expect(recording[0]).toEqual({ type: "recording", bytes: 100 * 1024, seconds: 1, bitrate: 104_800 });
    expect(percents).toEqual([]);
    // No reader of the cleanup state may ever be told to delete a recording.
    for (const s of states)
      expect(s).toEqual({ destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] });
    expect(fs.existsSync(file)).toBe(true);
  });

  it("stops itself at the length cap, measured by ffmpeg's clock", async () => {
    const out = dir();
    const file = fromNow(out);
    process.env.FAKE_TICKS = "200";
    process.env.FAKE_TICK_MS = "20";
    const result = await runVideoDownload(FAKE, args(out, { live: { maxSeconds: 4 } }), () => undefined);
    expect(result.live?.endedBy).toBe("cap");
    expect(result.live?.seconds).toBeGreaterThanOrEqual(4);
    expect(result.live?.seconds).toBeLessThan(8);
    expect(result.filePath).toBe(file);
  });

  it("stops a from-start recording at the cap, measured by finished fragments", async () => {
    const out = dir();
    const video = path.join(out, "ISS (abc).f160.mp4");
    const merged = path.join(out, "ISS (abc).mp4");
    setup({ stdout: [`[download] Destination: ${video}`], touch: [`${video}.part`] });
    process.env.FAKE_TICK_STDOUT = "1";
    // yt-dlp's progress line with the live fields: bytes, -, -, speed, -, fragments, offered, fragment length, stream, tbr.
    process.env.FAKE_TICK = `1: ${PROGRESS_TAG}{n}000:NA:NA:5000:NA:{n}:16977:5.0:0:100`;
    process.env.FAKE_TICKS = "100";
    process.env.FAKE_INT_RENAME = JSON.stringify([`${video}.part`, merged]);
    process.env.FAKE_INT_STDOUT = [
      `[Merger] Merging formats into "${merged}"`,
      `THE-DOWNLOADER-FILEPATH:${merged}`,
    ].join("\n");
    const events: YtdlpEvent[] = [];
    const result = await runVideoDownload(
      FAKE,
      args(out, { live: { fromStart: true, maxSeconds: 20 } }),
      () => undefined,
      (e) => events.push(e),
    );
    expect(result.live?.endedBy).toBe("cap");
    expect(result.live?.seconds).toBeGreaterThanOrEqual(20);
    expect(result.live?.seconds).toBeLessThan(40);
    expect(result.filePath).toBe(merged);
    expect(events.some((e) => e.type === "progress")).toBe(false);
    expect(events.find((e) => e.type === "recording")).toEqual({
      type: "recording",
      bytes: 1000,
      seconds: 5,
      bitrate: 1600,
    });
  });

  it("keeps what a silent tool left when the idle watchdog ends it", async () => {
    const out = dir();
    const file = path.join(out, "ISS (abc).mp4");
    setup({ stdout: [`[download] Destination: ${file}`], touch: [`${file}.part`] });
    process.env.FAKE_HANG_MS = "5000";
    const result = await runVideoDownload(FAKE, args(out, { idleMs: 300 }), () => undefined);
    expect(result.live?.endedBy).toBe("idle");
    expect(result.live?.leftovers).toEqual([`${file}.part`]);
    expect(result.filePath).toBe("");
    expect(result.failure).toMatch(/no output/);
    expect(fs.existsSync(`${file}.part`)).toBe(true);
  });

  it("keeps the leftover when the tool fails, with its error", async () => {
    const out = dir();
    const file = path.join(out, "ISS (abc).mp4");
    setup({
      stdout: [`[download] Destination: ${file}`],
      stderr: ["ERROR: [youtube] abc: The stream went away"],
      touch: [`${file}.part`],
    });
    process.env.FAKE_EXIT = "1";
    const result = await runVideoDownload(FAKE, args(out), () => undefined);
    expect(result.live?.endedBy).toBe("error");
    expect(result.live?.leftovers).toEqual([`${file}.part`]);
    expect(result.failure).toContain("The stream went away");
  });

  it("finishes what it has when the site refuses, and says so", async () => {
    const out = dir();
    const file = fromNow(out);
    process.env.FAKE_STDERR = "ERROR: [youtube] abc: HTTP Error 429: Too Many Requests";
    process.env.FAKE_HANG_MS = "5000";
    const result = await runVideoDownload(FAKE, args(out), () => undefined);
    expect(result.live?.endedBy).toBe("blocked");
    expect(result.failure).toContain("429");
    expect(result.filePath).toBe(file);
  });

  it("fails with the site's refusal when it comes before anything is recorded", async () => {
    const out = dir();
    setup({ stderr: ["ERROR: [youtube] abc: Sign in to confirm you're not a bot"] });
    process.env.FAKE_HANG_MS = "300";
    process.env.FAKE_EXIT = "1";
    await expect(runVideoDownload(FAKE, args(out), () => undefined)).rejects.toThrow("not a bot");
  });

  it("says the stream ended when the tool ends by itself", async () => {
    const out = dir();
    const file = path.join(out, "ISS (abc).mp4");
    setup({ stdout: [`[download] Destination: ${file}`, `THE-DOWNLOADER-FILEPATH:${file}`], touch: [file] });
    const result = await runVideoDownload(FAKE, args(out), () => undefined);
    expect(result.live?.endedBy).toBe("ended");
    expect(result.filePath).toBe(file);
  });

  it("rejects when nothing of the recording is on disk", async () => {
    const out = dir();
    setup({ stderr: ["ERROR: [youtube] abc: This live event has ended."] });
    process.env.FAKE_EXIT = "1";
    await expect(runVideoDownload(FAKE, args(out), () => undefined)).rejects.toThrow("This live event has ended.");
  });

  it("discards everything on a cancel", async () => {
    const out = dir();
    const file = fromNow(out);
    process.env.FAKE_TICKS = "200";
    process.env.FAKE_TICK_MS = "30";
    const cancel = new AbortController();
    await expect(
      runVideoDownload(
        FAKE,
        args(out, { abortSignal: cancel.signal }),
        () => undefined,
        (e) => {
          if (e.type === "recording") cancel.abort();
        },
      ),
    ).rejects.toBeInstanceOf(AbortError);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
    expect(fs.readdirSync(out)).toEqual([]);
  });

  it("reports waiting, and the idle watchdog leaves a wait alone", async () => {
    const out = dir();
    const file = path.join(out, "ISS (abc).mp4");
    setup({
      stdout: [
        "[wait] Waiting for 00:02:00 - Press Ctrl+C to try now",
        "[wait] Remaining time until next attempt: 00:01:59",
      ],
    });
    process.env.FAKE_HANG_MS = "1200";
    process.env.FAKE_AFTER = [
      "[wait] Wait period ended; Re-extracting data",
      `[download] Destination: ${file}`,
      `THE-DOWNLOADER-FILEPATH:${file}`,
    ].join("\n");
    process.env.FAKE_TOUCH = JSON.stringify([file]);
    const events: YtdlpEvent[] = [];
    const before = Date.now();
    const result = await runVideoDownload(
      FAKE,
      args(out, { idleMs: 300, live: { wait: { min: 120, max: 300 } } }),
      () => undefined,
      (e) => events.push(e),
    );
    expect(result.live?.endedBy).toBe("ended");
    const waiting = events.find((e) => e.type === "waiting");
    expect(waiting).toBeDefined();
    const startsAt = (waiting as { startsAt?: number }).startsAt!;
    expect(startsAt).toBeGreaterThanOrEqual(before + 119_000);
    expect(startsAt).toBeLessThanOrEqual(Date.now() + 120_000);
  });

  it("the idle watchdog is back once the wait is over", async () => {
    const out = dir();
    setup({
      stdout: ["[wait] Waiting for 00:02:00 - Press Ctrl+C to try now", "[wait] Wait period ended; Re-extracting data"],
    });
    process.env.FAKE_HANG_MS = "5000";
    await expect(runVideoDownload(FAKE, args(out, { idleMs: 300 }), () => undefined)).rejects.toThrow(/no output/);
  });

  it("a finish before the recording started ends the tool and saves nothing", async () => {
    const out = dir();
    setup({ stdout: ["[wait] Waiting for 00:02:00 - Press Ctrl+C to try now"] });
    process.env.FAKE_HANG_MS = "10000";
    // yt-dlp takes SIGINT during a wait as "try now"; this one would keep going if it got one.
    process.env.FAKE_INT = "ignore";
    const finish = new AbortController();
    const started = Date.now();
    await expect(
      runVideoDownload(
        FAKE,
        args(out, { finishSignal: finish.signal }),
        () => undefined,
        (e) => {
          if (e.type === "waiting") finish.abort();
        },
      ),
    ).rejects.toBeInstanceOf(AbortError);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe("runVideoDownload without live", () => {
  it("never reports a recording and leaves the live filter to skip a stream", async () => {
    const out = dir();
    setup({ stdout: ["[download] ISS: does not pass filter (!is_live), skipping .."] });
    await expect(runVideoDownload(FAKE, { ...args(out), live: undefined }, () => undefined)).rejects.toThrow(
      "Live streams are not supported",
    );
  });
});

describe("runWithWatchdog interrupt", () => {
  it("asks the tool to finish and settles with its exit, not as an abort", async () => {
    process.env.FAKE_HANG_MS = "10000";
    const interrupt = new AbortController();
    const run = runWithWatchdog(FAKE, [], { idleMs: 60_000, interruptSignal: interrupt.signal });
    setTimeout(() => interrupt.abort(), 200);
    expect((await run).code).toBe(0);
  });

  it("ends a tool that ignores the interrupt after the grace", async () => {
    process.env.FAKE_HANG_MS = "10000";
    process.env.FAKE_INT = "ignore";
    const interrupt = new AbortController();
    const started = Date.now();
    const run = runWithWatchdog(FAKE, [], { idleMs: 60_000, interruptSignal: interrupt.signal, interruptGraceMs: 300 });
    setTimeout(() => interrupt.abort(), 200);
    const result = await run;
    expect(result.code).not.toBe(0);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("lets a step that has started finish past the grace", async () => {
    process.env.FAKE_HANG_MS = "1200";
    process.env.FAKE_INT = "ignore";
    const interrupt = new AbortController();
    const run = runWithWatchdog(FAKE, [], {
      idleMs: 60_000,
      interruptSignal: interrupt.signal,
      interruptGraceMs: 300,
      finishing: () => true,
    });
    setTimeout(() => interrupt.abort(), 100);
    expect((await run).code).toBe(0);
  });

  it("a cancel after an interrupt is still a cancel", async () => {
    process.env.FAKE_HANG_MS = "10000";
    process.env.FAKE_INT = "ignore";
    const interrupt = new AbortController();
    const cancel = new AbortController();
    const run = runWithWatchdog(FAKE, [], {
      idleMs: 60_000,
      interruptSignal: interrupt.signal,
      abortSignal: cancel.signal,
    });
    setTimeout(() => interrupt.abort(), 100);
    setTimeout(() => cancel.abort(), 300);
    await expect(run).rejects.toBeInstanceOf(AbortError);
  });
});
