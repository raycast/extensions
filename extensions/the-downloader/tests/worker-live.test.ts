// tests/worker-live.test.ts
import { describe, it, expect, afterEach, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  JobResult,
  JobState,
  VideoJobSpec,
  createJobDir,
  jobsRoot,
  readJson,
  recoveryFile,
  touch,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { StreamNotStartedError } from "../src/lib/live";
import { VideoDownloadResult } from "../src/lib/ytdlp";
import { runJob } from "../src/worker/run-job";

// A wait without a limit of its own gives up after the default; a short one here, so the test can see it.
vi.mock("../src/lib/limit-constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/limit-constants")>()),
  LIVE_WAIT_GIVE_UP_MS: 500,
}));

const LIVE = path.resolve("tests/fixtures/fake-live-ytdlp.mjs");
const FFMPEG = path.resolve("tests/fixtures/fake-ffmpeg.mjs");
const YTDLP = path.resolve("tests/fixtures/fake-ytdlp.mjs");
const STATS = "frame=  {n}0 fps= 15 q=-1.0 size=     {n}00KiB time=00:00:{nn}.00 bitrate= 104.8kbits/s speed=1.0x";

function has(tool: string): boolean {
  try {
    execFileSync(tool, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
// The recording is finished with the machine's ffmpeg; without it there is nothing to finish with.
const tools = has("ffmpeg") && has("ffprobe");
const d = describe.skipIf(!tools);

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

/** What a from-now recording is on disk: MPEG-TS with H.264 and AAC, whatever its name says. */
function ts(file: string) {
  execFileSync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    ...["-f", "lavfi", "-i", "testsrc=size=64x48:rate=10:duration=2"],
    ...["-f", "lavfi", "-i", "sine=frequency=440:duration=2"],
    ...["-c:v", "libx264", "-g", "5", "-pix_fmt", "yuv420p", "-c:a", "aac", "-f", "mpegts", file],
  ]);
  return file;
}
const formatOf = (file: string) =>
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=format_name", "-of", "csv=p=0", file], {
    encoding: "utf8",
  }).trim();

type LivePart = NonNullable<VideoJobSpec["live"]>;

/** A live job folder and the folder it records into. */
function job(o: { live?: VideoJobSpec["options"]["live"]; spec?: Partial<LivePart>; idleMs?: number } = {}) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "live-out-"));
  const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "live-job-"))), "run-1");
  const spec: VideoJobSpec = {
    schema: 1,
    runId: "run-1",
    key: "k",
    kind: "video",
    createdAt: Date.now(),
    init: { kind: "video", url: "https://www.youtube.com/@NASA/live", folder: out, title: "ISS" },
    binaryPath: LIVE,
    options: {
      url: "https://www.youtube.com/@NASA/live",
      format: "worst#mp4",
      outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
      ffmpegPath: "ffmpeg",
      live: o.live ?? {},
      ...(o.idleMs ? { idleMs: o.idleMs } : {}),
    },
    live: {
      finish: { ffmpegPath: "ffmpeg", target: { kind: "video", container: "mp4" }, title: "ISS live" },
      minFreeBytes: 0,
      ...o.spec,
    },
    list: false,
    noun: "video",
    verb: "Download",
    notify: false,
  };
  writeJsonAtomic(path.join(dir, "job.json"), spec);
  return { dir, out };
}

/**
 * A from-now recording as yt-dlp makes it: ffmpeg writes `<file>.part` (real MPEG-TS here, so it can be finished)
 * and prints its statistics; on SIGINT yt-dlp renames it and prints the final path.
 */
function fromNow(out: string, o: { real?: boolean } = {}) {
  const file = path.join(out, "ISS (abc).mp4");
  if (o.real !== false) ts(`${file}.part`);
  else process.env.FAKE_TOUCH = JSON.stringify([`${file}.part`]);
  process.env.FAKE_STDOUT = `[download] Destination: ${file}`;
  process.env.FAKE_TICK = STATS;
  process.env.FAKE_TICKS = "500";
  process.env.FAKE_TICK_MS = "30";
  process.env.FAKE_INT_RENAME = JSON.stringify([`${file}.part`, file]);
  process.env.FAKE_INT_STDOUT = `THE-DOWNLOADER-FILEPATH:${file}`;
  return file;
}

const resultOf = (dir: string) => readJson<JobResult>(path.join(dir, "result.json"))!;
const stateOf = (dir: string) => readJson<JobState>(path.join(dir, "state.json"));
const valueOf = (dir: string) => {
  const outcome = resultOf(dir).outcome;
  if (!outcome.ok) throw new Error(`job failed: ${JSON.stringify(outcome.error)}`);
  return outcome.value as VideoDownloadResult;
};

/** The first state that passes `test`, polled while the job runs (bounded, so a failure ends). */
async function stateWhen(dir: string, test: (state: JobState) => boolean): Promise<JobState | undefined> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const state = stateOf(dir);
    if (state && test(state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return undefined;
}
// Recording, with its files named: a finish before then saves nothing (there is nothing yet).
const recording = (state: JobState) =>
  state.live?.phase === "recording" && (state.live?.leftovers.length ?? 0) > 0 && state.children.length > 0;

d("the worker, recording a live stream", () => {
  it("saves a finished file on a finish, with the recording's files listed while it ran", async () => {
    const { dir, out } = job();
    const file = fromNow(out);
    let running: JobState | undefined;
    const stop = (async () => {
      running = await stateWhen(dir, recording);
      fs.writeFileSync(path.join(dir, "stop"), "finish");
    })();
    await runJob(dir);
    await stop;
    expect(running?.live?.leftovers).toContain(`${file}.part`);
    // A recording is never handed to a reader as something to clean up.
    expect(running?.cleanup).toEqual({ destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] });
    const value = valueOf(dir);
    expect(value.filePath).toBe(file);
    expect(value.files).toEqual([file]);
    expect(value.live?.endedBy).toBe("finish");
    expect(value.live?.leftovers).toEqual([]);
    expect(formatOf(file)).toContain("mp4");
    expect(fs.readdirSync(out)).toEqual(["ISS (abc).mp4"]);
    expect(resultOf(dir).savedCount).toBe(1);
    // A settle that found the worker dead now would find the recording saved, not lost.
    expect(stateOf(dir)!.live).toEqual({ phase: "finishing", leftovers: [file] });
  }, 20000);

  it("discards the recording on a cancel", async () => {
    const { dir, out } = job();
    fromNow(out);
    const stop = (async () => {
      await stateWhen(dir, recording);
      fs.writeFileSync(path.join(dir, "stop"), "cancel");
    })();
    await runJob(dir);
    await stop;
    expect(resultOf(dir).outcome).toEqual({ ok: false, error: { name: "AbortError", message: "aborted" } });
    expect(fs.readdirSync(out)).toEqual([]);
    // Nothing deleted is named as something to finish.
    expect(stateOf(dir)!.live?.leftovers).toEqual([]);
  }, 20000);

  it("a cancel while the recording is being finished leaves nothing of it", async () => {
    const { dir, out } = job({ spec: { finish: { ffmpegPath: FFMPEG, target: { kind: "video", container: "mp4" } } } });
    // Two streams; yt-dlp closes one into the file it reports and leaves the other's .part.
    const one = path.join(out, "ISS (abc).f1.mp4");
    const two = path.join(out, "ISS (abc).f2.mp4");
    const file = path.join(out, "ISS (abc).mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${one}.part`, `${two}.part`]);
    process.env.FAKE_STDOUT = [`[download] Destination: ${one}`, `[download] Destination: ${two}`].join("\n");
    process.env.FAKE_TICK = STATS;
    process.env.FAKE_TICKS = "500";
    process.env.FAKE_TICK_MS = "30";
    process.env.FAKE_INT_RENAME = JSON.stringify([`${one}.part`, file]);
    process.env.FAKE_INT_STDOUT = `THE-DOWNLOADER-FILEPATH:${file}`;
    process.env.FAKE_FF_PROBE_HANG_MS = "10000";
    const stop = (async () => {
      await stateWhen(dir, recording);
      fs.writeFileSync(path.join(dir, "stop"), "finish");
      await stateWhen(dir, (state) => state.live?.phase === "finishing");
      fs.writeFileSync(path.join(dir, "stop"), "cancel");
    })();
    await runJob(dir);
    await stop;
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.readdirSync(out)).toEqual([]);
    expect(stateOf(dir)!.live?.leftovers).toEqual([]);
  }, 20000);

  it("takes a stop file that says anything else as a cancel", async () => {
    const { dir, out } = job();
    fromNow(out);
    const stop = (async () => {
      await stateWhen(dir, recording);
      touch(path.join(dir, "stop"));
    })();
    await runJob(dir);
    await stop;
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.readdirSync(out)).toEqual([]);
  }, 20000);

  it("records on through a pause and a word it does not know, and saves on a finish after them", async () => {
    const { dir, out } = job();
    const file = fromNow(out);
    let between: { result: boolean; files: string[] } | undefined;
    const stop = (async () => {
      await stateWhen(dir, recording);
      fs.writeFileSync(path.join(dir, "stop"), "pause");
      await new Promise((resolve) => setTimeout(resolve, 800));
      fs.writeFileSync(path.join(dir, "stop"), "later");
      await new Promise((resolve) => setTimeout(resolve, 800));
      between = { result: fs.existsSync(path.join(dir, "result.json")), files: fs.readdirSync(out) };
      fs.writeFileSync(path.join(dir, "stop"), "finish");
    })();
    await runJob(dir);
    await stop;
    // Still recording after both: nothing ended and nothing was discarded or marked paused.
    expect(between).toEqual({ result: false, files: ["ISS (abc).mp4.part"] });
    expect(fs.existsSync(path.join(dir, "paused"))).toBe(false);
    expect(valueOf(dir).filePath).toBe(file);
    expect(valueOf(dir).live?.endedBy).toBe("finish");
  }, 20000);

  it("a cancel after a finish is still a cancel", async () => {
    const { dir, out } = job();
    const file = fromNow(out);
    // yt-dlp still busy closing the file when the cancel comes.
    process.env.FAKE_INT_HANG_MS = "3000";
    const stop = (async () => {
      await stateWhen(dir, recording);
      fs.writeFileSync(path.join(dir, "stop"), "finish");
      await new Promise((resolve) => setTimeout(resolve, 500));
      fs.writeFileSync(path.join(dir, "stop"), "cancel");
    })();
    await runJob(dir);
    await stop;
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.readdirSync(out)).toEqual([]);
  }, 20000);

  it("stops at the length cap with a saved file", async () => {
    const { dir, out } = job({ live: { maxSeconds: 3 } });
    const file = fromNow(out);
    await runJob(dir);
    const value = valueOf(dir);
    expect(value.live?.endedBy).toBe("cap");
    expect(value.live?.seconds).toBeGreaterThanOrEqual(3);
    expect(value.filePath).toBe(file);
    expect(formatOf(file)).toContain("mp4");
  }, 20000);

  it("stops when the disk is almost full, with a saved file", async () => {
    const { dir, out } = job({ spec: { minFreeBytes: Number.MAX_SAFE_INTEGER } });
    const file = fromNow(out);
    await runJob(dir);
    const value = valueOf(dir);
    expect(value.live?.endedBy).toBe("disk");
    expect(value.filePath).toBe(file);
    expect(formatOf(file)).toContain("mp4");
  }, 20000);

  it("finishes from the leftover when the tool dies, which state.json listed before it died", async () => {
    const { dir, out } = job();
    const file = fromNow(out);
    let listed: JobState | undefined;
    let partThen = false;
    const kill = (async () => {
      listed = await stateWhen(dir, recording);
      partThen = fs.existsSync(`${file}.part`);
      process.kill(listed!.children[0].pid, "SIGKILL");
    })();
    await runJob(dir);
    await kill;
    expect(listed?.live?.leftovers).toContain(`${file}.part`);
    expect(partThen).toBe(true);
    const value = valueOf(dir);
    expect(value.live?.endedBy).toBe("error");
    expect(value.filePath).toBe(file);
    expect(formatOf(file)).toContain("mp4");
    expect(fs.readdirSync(out)).toEqual(["ISS (abc).mp4"]);
  }, 20000);

  it("fails without deleting anything when the recording can't be finished, and names what it kept", async () => {
    const { dir, out } = job();
    const file = fromNow(out, { real: false });
    const stop = (async () => {
      await stateWhen(dir, recording);
      fs.writeFileSync(path.join(dir, "stop"), "finish");
    })();
    await runJob(dir);
    await stop;
    const outcome = resultOf(dir).outcome;
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error.name).toBe("FinishError");
    expect(outcome.error.kept).toEqual([file]);
    expect(outcome.error.message).toContain(file);
    expect(fs.readFileSync(file, "utf8")).toBe("recorded");
    expect(stateOf(dir)!.live).toEqual({ phase: "finishing", leftovers: [file] });
  }, 20000);

  it("takes a signal to the worker as a finish, not a discard, and says so", async () => {
    const { dir, out } = job();
    const file = fromNow(out);
    const signal = (async () => {
      await stateWhen(dir, recording);
      process.emit("SIGTERM", "SIGTERM");
    })();
    await runJob(dir);
    await signal;
    expect(valueOf(dir).live?.endedBy).toBe("stopped");
    expect(formatOf(file)).toContain("mp4");
  }, 20000);

  it("ends the tool without deleting anything when someone else declares the job over, and finishes nothing", async () => {
    const { dir, out } = job();
    const file = fromNow(out);
    const elsewhere: JobResult = {
      schema: 1,
      runId: "run-1",
      finishedAt: 1,
      savedCount: 0,
      outcome: { ok: false, error: { name: "InterruptedError", message: "elsewhere" } },
      snapshot: {
        kind: "video",
        url: "https://www.youtube.com/@NASA/live",
        folder: out,
        status: "running",
        stage: "prepare",
        streams: 1,
        streamIndex: 0,
        streamBytes: [],
        speedSamples: [],
        items: 0,
        itemSamples: [],
        startedAt: 1,
      },
    };
    const declare = (async () => {
      await stateWhen(dir, recording);
      writeJsonAtomic(path.join(dir, "result.json"), elsewhere);
    })();
    await runJob(dir);
    await declare;
    expect(resultOf(dir).outcome).toEqual(elsewhere.outcome);
    // The tool was ended, not asked to finish; whoever declared the job over finishes what it left.
    expect(fs.readdirSync(out)).toEqual(["ISS (abc).mp4.part"]);
    expect(formatOf(`${file}.part`)).toBe("mpegts");
  }, 20000);
});

d("the worker, letting go of a recording", () => {
  it("lets go during the finish: no finish starts after a release, and no exited tool is signalled", async () => {
    const { dir, out } = job({ spec: { finish: { ffmpegPath: FFMPEG, target: { kind: "video", container: "mp4" } } } });
    const file = fromNow(out);
    // A settle judges the worker dead while ffmpeg reads the recording: it marks a finish of its own.
    process.env.FAKE_FF_ON_PROBE = recoveryFile(dir, 1);
    process.env.FAKE_FF_PROBE_HANG_MS = "1500";
    const converted = path.join(out, "converted");
    process.env.FAKE_FF_ON_CONVERT = converted;
    const kill = vi.spyOn(process, "kill");
    let recorder = 0;
    let calls: unknown[][] = [];
    try {
      const stop = (async () => {
        const state = await stateWhen(dir, recording);
        recorder = state!.children[0].pid;
        fs.writeFileSync(path.join(dir, "stop"), "finish");
      })();
      await runJob(dir);
      await stop;
      calls = [...kill.mock.calls];
    } finally {
      kill.mockRestore();
    }
    expect(fs.existsSync(converted)).toBe(false);
    // The recorder had exited and been reaped long before the release: its group was never signalled.
    expect(recorder).toBeGreaterThan(0);
    // It was asked to finish while it ran.
    expect(calls).toContainEqual([recorder, "SIGINT"]);
    expect(calls.filter(([target]) => target === -recorder || target === recorder).length).toBe(1);
    // Nothing deleted, nothing published: the recording is the other finish's.
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.existsSync(path.join(dir, "result.json"))).toBe(false);
  }, 20000);

  it("ends a tool that ignores the release's SIGTERM", async () => {
    const { dir, out } = job();
    fromNow(out);
    process.env.FAKE_TICKS = "3000";
    process.env.FAKE_TERM = "ignore";
    const started = Date.now();
    const declare = (async () => {
      await stateWhen(dir, recording);
      fs.writeFileSync(recoveryFile(dir, 1), "{}");
    })();
    await runJob(dir);
    await declare;
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(fs.readdirSync(out)).toEqual(["ISS (abc).mp4.part"]);
  }, 30000);

  it.skipIf(process.platform === "win32")(
    "does not leave while a member of a released tool's group still runs",
    async () => {
      const { dir, out } = job();
      fromNow(out);
      process.env.FAKE_TICKS = "3000";
      // yt-dlp leaves at once on SIGTERM; its ffmpeg does not, and holds none of our pipes.
      const pidFile = path.join(out, "..", `${path.basename(out)}.child`);
      process.env.FAKE_CHILD_PIDFILE = pidFile;
      let member = 0;
      try {
        const declare = (async () => {
          await stateWhen(dir, recording);
          member = Number(fs.readFileSync(pidFile, "utf8"));
          fs.writeFileSync(recoveryFile(dir, 1), "{}");
        })();
        await runJob(dir);
        await declare;
        expect(member).toBeGreaterThan(0);
        expect(alive(member)).toBe(false);
      } finally {
        if (member && alive(member)) process.kill(member, "SIGKILL");
        fs.rmSync(pidFile, { force: true });
      }
    },
    30000,
  );
});

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

d("the worker's disk floor", () => {
  it("stops while the free space still holds a second copy of what was recorded, measured on disk", async () => {
    // A floor of one byte, which alone would never stop it.
    const { dir, out } = job({ spec: { minFreeBytes: 1 } });
    const file = fromNow(out);
    // The recording takes as much as is free (a sparse file, so nothing is written): no room to convert it. It is
    // its real size again once yt-dlp closes it.
    const real = fs.statSync(`${file}.part`).size;
    const disk = fs.statfsSync(out);
    fs.truncateSync(`${file}.part`, disk.bavail * disk.bsize);
    process.env.FAKE_INT_TRUNCATE = JSON.stringify([file, real]);
    await runJob(dir);
    const value = valueOf(dir);
    expect(value.live?.endedBy).toBe("disk");
    expect(value.filePath).toBe(file);
    expect(formatOf(file)).toContain("mp4");
  }, 30000);

  it("records on when there is room for the copy", async () => {
    const { dir, out } = job({ live: { maxSeconds: 2 }, spec: { minFreeBytes: 1 } });
    const file = fromNow(out);
    await runJob(dir);
    expect(valueOf(dir).live?.endedBy).toBe("cap");
    expect(formatOf(file)).toContain("mp4");
  }, 20000);
});

describe("the worker, waiting for a live stream", () => {
  const waitLines = ["[wait] Waiting for 00:05:00 - Press Ctrl+C to try now"];

  it("gives up after the wait limit, with nothing on disk", async () => {
    const { dir, out } = job({ live: { wait: { min: 300, max: 3600 } }, spec: { waitGiveUpMs: 500 } });
    process.env.FAKE_STDOUT = waitLines.join("\n");
    process.env.FAKE_HANG_MS = "20000";
    let waiting: JobState | undefined;
    const watch = stateWhen(dir, (state) => state.live?.phase === "waiting").then((s) => (waiting = s));
    const started = Date.now();
    await runJob(dir);
    await watch;
    expect(waiting?.live).toEqual({ phase: "waiting", leftovers: [] });
    expect(Date.now() - started).toBeLessThan(10_000);
    const outcome = resultOf(dir).outcome;
    expect(outcome).toMatchObject({ ok: false, error: { name: "StreamNotStartedError" } });
    expect(fs.readdirSync(out)).toEqual([]);
  }, 20000);

  it("gives up after 24 hours when the job sets no limit of its own", async () => {
    const { dir, out } = job({ live: { wait: { min: 300, max: 3600 } } });
    process.env.FAKE_STDOUT = waitLines.join("\n");
    process.env.FAKE_HANG_MS = "20000";
    const started = Date.now();
    await runJob(dir);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "StreamNotStartedError" } });
    expect(fs.readdirSync(out)).toEqual([]);
    // The default the mock above shortens.
    const actual = await vi.importActual<typeof import("../src/lib/limit-constants")>("../src/lib/limit-constants");
    expect(actual.LIVE_WAIT_GIVE_UP_MS).toBe(24 * 3600_000);
  }, 20000);

  it("says how long it waited", () => {
    expect(new StreamNotStartedError(24 * 3600_000).message).toBe("The stream didn't start within 24 hours.");
    expect(new StreamNotStartedError(3600_000).message).toBe("The stream didn't start within 1 hour.");
    expect(new StreamNotStartedError(90_000).message).toBe("The stream didn't start within 2 minutes.");
  });

  it("takes a finish while waiting as a cancel", async () => {
    const { dir, out } = job({ live: { wait: { min: 300, max: 3600 } } });
    process.env.FAKE_STDOUT = waitLines.join("\n");
    process.env.FAKE_HANG_MS = "20000";
    process.env.FAKE_INT = "ignore";
    const stop = (async () => {
      await stateWhen(dir, (state) => state.live?.phase === "waiting" && state.children.length > 0);
      fs.writeFileSync(path.join(dir, "stop"), "finish");
    })();
    const started = Date.now();
    await runJob(dir);
    await stop;
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.readdirSync(out)).toEqual([]);
  }, 20000);
});

describe("the worker, not recording", () => {
  it("takes a finish stop file on a download as a cancel and cleans up as before", async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "job-out-"));
    const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "job-"))), "run-1");
    const spec: VideoJobSpec = {
      schema: 1,
      runId: "run-1",
      key: "k",
      kind: "video",
      createdAt: Date.now(),
      init: { kind: "video", url: "https://e.com/v", folder: out, title: "Clip" },
      binaryPath: YTDLP,
      options: {
        url: "https://e.com/v",
        format: "best#mp4",
        outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
        ffmpegPath: "ffmpeg",
      },
      list: false,
      noun: "video",
      verb: "Download",
      notify: false,
    };
    writeJsonAtomic(path.join(dir, "job.json"), spec);
    const stream = path.join(out, "Clip (a).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    const stop = (async () => {
      const state = await stateWhen(dir, (s) => s.cleanup.destinations.length > 0);
      expect(state?.live).toBeUndefined();
      fs.writeFileSync(path.join(dir, "stop"), "finish");
    })();
    await runJob(dir);
    await stop;
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.existsSync(`${stream}.part`)).toBe(false);
    expect(stateOf(dir)!.live).toBeUndefined();
  }, 20000);
});
