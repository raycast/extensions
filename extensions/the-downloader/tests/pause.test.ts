// tests/pause.test.ts
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWorker } from "../scripts/build-worker.mjs";
import {
  JOB_FILE,
  JobResult,
  JobSpec,
  JobState,
  MarkerFile,
  PAUSED_FILE,
  PausedMarker,
  QUEUED_FILE,
  RESUMING_FILE,
  RESULT_FILE,
  STARTED_FILE,
  STATE_FILE,
  STOP_FILE,
  VideoJobSpec,
  createJobDir,
  jobKey,
  jobsRoot,
  readJson,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { isSameProcess, processStartTime } from "../src/lib/jobs/process";
import {
  JobEnv,
  Liveness,
  NewJob,
  NotPausableError,
  PausedJobError,
  canPause,
  claimWithoutWorker,
  jobLiveness,
  listJobs,
  pauseJob,
  pauseQueuedForSite,
  pumpQueue,
  readJob,
  reconcileDeadJob,
  requestStop,
  resumeJob,
  runBackgroundJob,
  startJob,
  startQueuedNow,
  stopJob,
  stopModeOf,
  takeResume,
  watchJob,
} from "../src/lib/jobs/client";
import { settleFinishedJobs } from "../src/lib/jobs/settle";
import { AbortError, PausedError } from "../src/lib/run";
import { CleanupState, coverFolderArgs, runVideoDownload } from "../src/lib/ytdlp";
import { describeJobOutcome } from "../src/lib/job-outcome";
import { workerExit } from "../src/worker/exit";
import { endedWithSiteBlock, runJob } from "../src/worker/run-job";

// Pause keeps, cancel removes. The real worker, built once, runs a stand-in tool that saves `item1.mp4`, then writes
// `item2<tag>.mp4.part` and waits for a `go2` file; a run that finds `item1.mp4` skips it, and one that finds the
// `.part` goes on from it, as yt-dlp does. Each step it takes is logged, so a test sees which run did what.

const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
let workerPath = "";
let tool = "";
let gate = "";
let fakeWorker = "";
let capped = "";
let base = "";
let env: JobEnv;
let log = "";

beforeAll(async () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "pause-bin-"));
  workerPath = path.join(bin, "download-worker.cjs");
  await buildWorker({ outfile: workerPath });
  tool = path.join(bin, "resumable-tool.mjs");
  fs.writeFileSync(
    tool,
    `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const folder = path.dirname(args[args.indexOf("-o") + 1]);
const log = (line) => fs.appendFileSync(path.join(path.dirname(folder), "log.txt"), line + "\\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => new Promise((r) => process.stdout.write(line + "\\n", () => r()));
const tag = process.env.TOOL_TAG ?? "";
log("start " + path.basename(folder));
for (const [name, go] of [["item1.mp4", "go1"], ["item2" + tag + ".mp4", "go2"]]) {
  const file = path.join(folder, name);
  if (fs.existsSync(file)) continue;
  await say("[download] Destination: " + file);
  const part = file + ".part";
  log(name + " from " + (fs.existsSync(part) ? fs.statSync(part).size : 0));
  fs.appendFileSync(part, "0123456789");
  while (!fs.existsSync(path.join(folder, go))) await sleep(30);
  fs.renameSync(part, file);
  await say("THE-DOWNLOADER-FILEPATH:" + file);
}
log("end " + path.basename(folder));
process.exit(0);
`,
    { mode: 0o755 },
  );
  gate = path.join(bin, "gate-tool.mjs");
  fs.writeFileSync(
    gate,
    `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const folder = path.dirname(args[args.indexOf("-o") + 1]);
fs.appendFileSync(path.join(path.dirname(folder), "log.txt"), "start " + path.basename(folder) + "\\n");
while (!fs.existsSync(path.join(folder, "go"))) await new Promise((r) => setTimeout(r, 30));
const file = path.join(folder, "done.mp4");
fs.writeFileSync(file, "x");
console.log("THE-DOWNLOADER-FILEPATH:" + file);
process.exit(0);
`,
    { mode: 0o755 },
  );
  // A list of ten videos as yt-dlp downloads it with an archive and a per-run limit: archived videos are skipped, each
  // new one is saved and recorded, and the run ends with 101 once `--max-downloads` new ones are saved. With
  // CAP_HOLD_AFTER it waits for a `go` file after that many, as a run caught by a pause. Each start is logged.
  capped = path.join(bin, "capped-tool.mjs");
  fs.writeFileSync(
    capped,
    `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const folder = path.dirname(opt("-o"));
const archive = opt("--download-archive");
const max = Number(opt("--max-downloads") ?? Infinity);
const hold = Number(process.env.CAP_HOLD_AFTER ?? 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => new Promise((r) => process.stdout.write(line + "\\n", () => r()));
fs.appendFileSync(process.env.CAP_LOG, "start " + (opt("--max-downloads") ?? "-") + "\\n");
const done = new Set(fs.existsSync(archive) ? fs.readFileSync(archive, "utf8").split("\\n").filter(Boolean) : []);
let saved = 0;
for (let i = 1; i <= 10; i++) {
  const id = "v" + i;
  await say("[download] Downloading item " + i + " of 10");
  if (done.has(id)) {
    await say("[download] " + id + ": has already been recorded in the archive");
    continue;
  }
  const file = path.join(folder, id + ".mp4");
  fs.writeFileSync(file, "x");
  await say("THE-DOWNLOADER-FILEPATH:" + file);
  fs.appendFileSync(archive, id + "\\n");
  saved++;
  if (saved === hold) while (!fs.existsSync(path.join(folder, "go"))) await sleep(30);
  if (saved >= max) process.exit(101);
}
process.exit(0);
`,
    { mode: 0o755 },
  );
  fakeWorker = path.join(bin, "fake-worker.mjs");
  fs.writeFileSync(
    fakeWorker,
    `import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2];
fs.appendFileSync(path.join(path.dirname(path.dirname(dir)), "log.txt"), "worker " + path.basename(dir) + "\\n");
setTimeout(() => undefined, 60_000);
`,
  );
});

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "pause-"));
  log = path.join(base, "log.txt");
  env = { jobsRoot: path.join(base, "jobs"), workerPath };
  fs.mkdirSync(env.jobsRoot, { recursive: true });
});

afterEach(async () => {
  for (const k of Object.keys(process.env)) {
    if (k.startsWith("FAKE_") || k.startsWith("CAP_") || k === "TOOL_TAG") delete process.env[k];
  }
  for (const job of listJobs(env.jobsRoot)) {
    if (!job.state) continue;
    for (const ref of [job.state.worker, ...job.state.children]) {
      if (ref.pid === process.pid || (await isSameProcess(ref)) !== "same") continue;
      try {
        process.kill(ref.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }
  if (process.platform !== "win32") spawnSync("pkill", ["-KILL", "-f", base]);
});

async function waitFor<T>(fn: () => T | undefined | null | false, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

const logLines = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : []);
const has = (dir: string, file: string) => fs.existsSync(path.join(dir, file));
const stateOf = (dir: string) => readJson<JobState>(path.join(dir, STATE_FILE));
const resultOf = (dir: string) => readJson<JobResult>(path.join(dir, RESULT_FILE));
const out = (name: string) => path.join(base, name);
const go = (name: string, file: string) => fs.writeFileSync(path.join(out(name), file), "");
/** The files a download left in its folder, without the gate files the test wrote. */
const leftIn = (name: string) =>
  fs
    .readdirSync(out(name))
    .filter((f) => !/^go\d?$/.test(f))
    .sort();

/** A video download into `<base>/<name>`, run by `binary` (the resumable tool unless told otherwise). */
function video(name: string, binary = tool, patch: Partial<NewJob> = {}): NewJob {
  const folder = out(name);
  fs.mkdirSync(folder, { recursive: true });
  const url = `https://${name}.example/watch`;
  return {
    kind: "video",
    init: { kind: "video", url, folder, title: name, format: "1080p · MP4" },
    binaryPath: binary,
    options: { url, format: "best#mp4", outputTemplate: path.join(folder, "%(title)s.%(ext)s"), ffmpegPath: "ffmpeg" },
    list: true,
    noun: "video",
    verb: "Download",
    notify: false,
    ...patch,
  } as NewJob;
}

/** A job folder made by hand, waiting (`queued`) unless told otherwise, whose worker is the fake one. */
function handMade(
  name: string,
  o: { url?: string; markers?: ("queued" | "started" | "paused")[]; kind?: "video" | "website"; live?: boolean } = {},
): string {
  const dir = createJobDir(env.jobsRoot, name);
  const url = o.url ?? `https://${name}.example/watch`;
  const folder = out(name);
  fs.mkdirSync(folder, { recursive: true });
  const common = {
    init: { kind: o.kind ?? "video", url, folder, title: name },
    notify: false,
    worker: { path: fakeWorker },
    schema: 1,
    runId: name,
    key: jobKey({ kind: o.kind ?? "video", url, folder }),
    createdAt: Date.now(),
  };
  const spec =
    o.kind === "website"
      ? {
          ...common,
          kind: "website",
          url,
          folder,
          save: { mode: "markdown", localImages: false },
          titles: { done: "Saved", failed: "Failed" },
        }
      : {
          ...common,
          kind: "video",
          binaryPath: tool,
          options: {
            url,
            format: "best#mp4",
            outputTemplate: path.join(folder, "%(title)s.%(ext)s"),
            ffmpegPath: "ffmpeg",
            ...(o.live ? { live: {} } : {}),
          },
          list: false,
          noun: "video",
          verb: "Download",
        };
  writeJsonAtomic(path.join(dir, JOB_FILE), spec as JobSpec);
  for (const marker of o.markers ?? ["queued"]) {
    const value = marker === "paused" ? { schema: 1, at: Date.now(), reason: "user" } : { schema: 1, at: Date.now() };
    writeJsonAtomic(path.join(dir, marker), value);
  }
  return dir;
}

describe("runVideoDownload, paused", () => {
  it("keeps the partial files, puts a shielded picture back and rejects with PausedError", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pause-ytdlp-"));
    // A picture the person saved earlier, under the name yt-dlp gives the cover it fetches.
    const picture = path.join(folder, "Clip (abc).webp");
    fs.writeFileSync(picture, "mine");
    const merged = path.join(folder, "Clip (abc).f251.webm");
    const stream = path.join(folder, "Clip (abc).f137.mp4");
    const partials = [merged, `${stream}.part`, `${stream}.ytdl`, `${stream}.part-Frag1`];
    // yt-dlp's moves: the audio stream is finished (it waits for the merge), the video is half way, and the cover took
    // the picture's name (written over it, empty).
    process.env.FAKE_TOUCH = JSON.stringify([...partials, picture]);
    process.env.FAKE_STDOUT = [
      `[download] Destination: ${merged}`,
      `[download] Destination: ${stream}`,
      `Deleting existing file ${picture}`,
      `[info] Writing video thumbnail 1 to: ${picture}`,
    ].join("\n");
    process.env.FAKE_HANG_MS = "30000";
    const pause = new AbortController();
    const states: CleanupState[] = [];
    const running = runVideoDownload(
      FAKE,
      {
        url: "https://e.com/v",
        format: "best#mp4",
        outputTemplate: path.join(folder, "%(title)s (%(id)s).%(ext)s"),
        ffmpegPath: "ffmpeg",
        embedMetadata: true,
        pauseSignal: pause.signal,
        onCleanupState: (s) => states.push(structuredClone(s)),
      },
      () => undefined,
    );
    await waitFor(() => states.some((s) => s.destinations.length === 2 && s.touched.includes(picture)));
    expect(states.some((s) => s.shield.length === 1)).toBe(true);
    pause.abort();
    await expect(running).rejects.toBeInstanceOf(PausedError);
    for (const file of partials) expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(picture, "utf8")).toBe("mine");
    expect(fs.readdirSync(folder).filter((f) => f.endsWith(".keep"))).toEqual([]);
    // What a stop of the paused download would remove: the partial files, and no picture to put back.
    expect(states.at(-1)).toEqual({ destinations: [merged, stream], mergeTargets: [], extras: [], touched: [], shield: [] });
  }, 15000);

  it("takes a stop that comes with the pause for a stop", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pause-ytdlp-"));
    const stream = path.join(folder, "Clip (abc).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    const pause = new AbortController();
    const stop = new AbortController();
    let named = false;
    const running = runVideoDownload(
      FAKE,
      {
        url: "https://e.com/v",
        format: "best#mp4",
        outputTemplate: path.join(folder, "%(title)s (%(id)s).%(ext)s"),
        ffmpegPath: "ffmpeg",
        abortSignal: stop.signal,
        pauseSignal: pause.signal,
        onCleanupState: (s) => (named ||= s.destinations.length > 0),
      },
      () => undefined,
    );
    await waitFor(() => named);
    pause.abort();
    stop.abort();
    await expect(running).rejects.toBeInstanceOf(AbortError);
    expect(fs.existsSync(`${stream}.part`)).toBe(false);
  }, 15000);
});

/** A video job folder for `runJob` in this process, run by the fake yt-dlp. */
function inProcessJob(patch: Partial<VideoJobSpec> = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pause-out-"));
  const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "pause-job-"))), "run-1");
  const spec: VideoJobSpec = {
    schema: 1,
    runId: "run-1",
    key: "k",
    kind: "video",
    createdAt: Date.now(),
    init: { kind: "video", url: "https://e.com/v", folder, title: "Clip" },
    binaryPath: FAKE,
    options: {
      url: "https://e.com/v",
      format: "best#mp4",
      outputTemplate: path.join(folder, "%(title)s (%(id)s).%(ext)s"),
      ffmpegPath: "ffmpeg",
    },
    list: false,
    noun: "video",
    verb: "Download",
    notify: true,
    ...patch,
  };
  writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  return { dir, folder };
}

describe("the worker, paused", () => {
  it("leaves the paused marker and the partial files' list instead of a result, and says nothing", async () => {
    const notes: string[] = [];
    const { dir, folder } = inProcessJob();
    const stream = path.join(folder, "Clip (a).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    const pausing = (async () => {
      await waitFor(() => stateOf(dir)?.cleanup.destinations.length);
      requestStop(dir, "pause");
    })();
    const started = Date.now();
    const end = await runJob(dir, { notify: async (_t, message) => void notes.push(message) });
    await pausing;
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(end).toEqual({});
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(readJson<PausedMarker>(path.join(dir, PAUSED_FILE))).toMatchObject({ schema: 1, reason: "user" });
    const state = stateOf(dir)!;
    expect(state.children).toEqual([]);
    expect(state.cleanup).toEqual({ destinations: [stream], mergeTargets: [], extras: [], touched: [], shield: [] });
    expect(fs.existsSync(`${stream}.part`)).toBe(true);
    expect(notes).toEqual([]);

    // A worker that starts on the paused job (a pump that started it as it was paused) does nothing at all.
    const before = fs.readFileSync(path.join(dir, STATE_FILE), "utf8");
    await runJob(dir, { notify: async (_t, message) => void notes.push(message) });
    expect(fs.readFileSync(path.join(dir, STATE_FILE), "utf8")).toBe(before);
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(notes).toEqual([]);
  }, 15000);

  it("marks the job paused and runs nothing when it starts with a pause asked of it", async () => {
    const { dir, folder } = inProcessJob();
    process.env.FAKE_TOUCH = JSON.stringify([path.join(folder, "touched")]);
    requestStop(dir, "pause");
    await runJob(dir);
    expect(has(dir, PAUSED_FILE)).toBe(true);
    expect(has(dir, STATE_FILE)).toBe(false);
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(fs.readdirSync(folder)).toEqual([]);
  });

  it("leaves a paused job alone, whatever its stop file says", async () => {
    const { dir, folder } = inProcessJob();
    process.env.FAKE_TOUCH = JSON.stringify([path.join(folder, "touched")]);
    writeJsonAtomic(path.join(dir, PAUSED_FILE), { schema: 1, at: Date.now(), reason: "blocked" });
    await runJob(dir);
    expect(has(dir, STATE_FILE)).toBe(false);
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(fs.readdirSync(folder)).toEqual([]);
    expect(readJson<PausedMarker>(path.join(dir, PAUSED_FILE))!.reason).toBe("blocked");
  });

  it("goes on from the paused run's files and list, and counts both runs' files", async () => {
    const { dir, folder } = inProcessJob({ list: true });
    const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    writeJsonAtomic(path.join(dir, JOB_FILE), { ...spec, options: { ...spec.options, playlist: {} } });
    const first = path.join(folder, "A (a).mp4");
    const stream = path.join(folder, "B (b).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([first, `${stream}.part`]);
    process.env.FAKE_STDOUT = [`THE-DOWNLOADER-FILEPATH:${first}`, `[download] Destination: ${stream}`].join("\n");
    process.env.FAKE_HANG_MS = "30000";
    const pausing = (async () => {
      await waitFor(() => stateOf(dir)?.cleanup.destinations.length);
      requestStop(dir, "pause");
    })();
    await runJob(dir);
    await pausing;
    expect(stateOf(dir)!.savedCount).toBe(1);

    // Resumed by hand as resumeJob leaves it (no pump here: this process is the worker).
    fs.rmSync(path.join(dir, STOP_FILE));
    fs.rmSync(path.join(dir, PAUSED_FILE));
    const second = path.join(folder, "B (b).mp4");
    const other = path.join(folder, "C (c).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${other}.part`]);
    process.env.FAKE_STDOUT = [`[download] Destination: ${other}`, `THE-DOWNLOADER-FILEPATH:${second}`].join("\n");
    process.env.FAKE_HANG_MS = "500";
    let during: JobState | undefined;
    const watching = (async () => {
      during = await waitFor(() => {
        const state = stateOf(dir);
        return state && state.cleanup.destinations.includes(other) ? state : undefined;
      });
    })();
    await runJob(dir);
    await watching;
    // While it ran, a stop would have removed what either run left.
    expect(during!.cleanup.destinations).toEqual([stream, other]);
    const result = resultOf(dir)!;
    expect(result.outcome.ok).toBe(true);
    expect(result.savedCount).toBe(2);
  }, 20000);

  it("removes what the paused run left when the resumed run is stopped", async () => {
    const { dir, folder } = inProcessJob();
    const old = path.join(folder, "Clip (a).f137.mp4");
    fs.writeFileSync(`${old}.part`, "x");
    // The paused run's last state, as a pausing worker leaves it.
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      schema: 1,
      runId: "run-1",
      worker: { pid: 1, startedAt: "" },
      heartbeatAt: Date.now() - 1000,
      snapshot: { kind: "video", url: "https://e.com/v", folder, status: "running" },
      savedCount: 0,
      children: [],
      cleanup: { destinations: [old], mergeTargets: [], extras: [], touched: [], shield: [] },
    });
    const fresh = path.join(folder, "Clip (a).f399.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${fresh}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${fresh}`;
    process.env.FAKE_HANG_MS = "30000";
    const stopping = (async () => {
      await waitFor(() => stateOf(dir)?.cleanup.destinations.includes(fresh));
      requestStop(dir, "cancel");
    })();
    await runJob(dir);
    await stopping;
    expect(resultOf(dir)!.outcome).toEqual({ ok: false, error: { name: "AbortError", message: "aborted" } });
    expect(fs.readdirSync(folder)).toEqual([]);
  }, 15000);

  it("names the cover folder of a custom name in its paused state, which a stop of the paused job removes", async () => {
    const { dir, folder } = inProcessJob();
    const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    const options = {
      ...spec.options,
      outputTemplate: path.join(folder, "%(title).180B.%(ext)s"),
      customName: true,
      embedMetadata: true,
    };
    writeJsonAtomic(path.join(dir, JOB_FILE), { ...spec, options });
    const own = path.join(folder, coverFolderArgs(options)![3].slice(5));
    fs.mkdirSync(own);
    // yt-dlp wrote it before it printed a line this run reads.
    process.env.FAKE_TOUCH = JSON.stringify([path.join(own, "Clip.mp4.part")]);
    process.env.FAKE_HANG_MS = "30000";
    const pausing = (async () => {
      await waitFor(() => fs.existsSync(path.join(own, "Clip.mp4.part")) && stateOf(dir)?.cleanup.coverFolder);
      requestStop(dir, "pause");
    })();
    await runJob(dir);
    await pausing;
    expect(has(dir, PAUSED_FILE)).toBe(true);
    expect(stateOf(dir)!.cleanup).toEqual({
      destinations: [],
      mergeTargets: [],
      extras: [],
      touched: [],
      shield: [],
      coverFolder: own,
      finished: [],
    });
    expect(fs.readdirSync(own)).toEqual(["Clip.mp4.part"]);
    const result = await stopJob(dir, { graceMs: 2000 });
    expect(result.outcome).toEqual({ ok: false, error: { name: "AbortError", message: "aborted" } });
    expect(fs.readdirSync(folder)).toEqual([]);
  }, 15000);

  it("reports a job the site refused, and only such a job", async () => {
    const spec = { kind: "video" } as JobSpec;
    const block = "ERROR: [youtube] a: HTTP Error 429: Too Many Requests";
    expect(endedWithSiteBlock(spec, { ok: false, error: { name: "Error", message: block } })).toBe(true);
    expect(endedWithSiteBlock(spec, { ok: true, value: { filePath: "", files: [], blocked: true } })).toBe(true);
    expect(endedWithSiteBlock(spec, { ok: true, value: { filePath: "", files: ["x"], failure: block } })).toBe(true);
    expect(
      endedWithSiteBlock({ kind: "gallery" } as JobSpec, {
        ok: false,
        error: { name: "GalleryDownloadError", message: "HttpError: '429 Too Many Requests'", files: 3 },
      }),
    ).toBe(true);
    expect(endedWithSiteBlock(spec, { ok: false, error: { name: "Error", message: "HTTP Error 500" } })).toBe(false);
    expect(endedWithSiteBlock(spec, { ok: true, value: { filePath: "a", files: ["a"] } })).toBe(false);
    expect(endedWithSiteBlock(spec, { ok: false, error: { name: "AbortError", message: "aborted" } })).toBe(false);
  });
});

describe("the stop file", () => {
  it("never replaces a cancel, never puts a pause over a finish, and lets a cancel replace a pause", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pause-stop-"));
    const said = () => fs.readFileSync(path.join(dir, STOP_FILE), "utf8");
    requestStop(dir, "pause");
    expect(said()).toBe("pause");
    requestStop(dir, "cancel");
    expect(said()).toBe("cancel");
    requestStop(dir, "pause");
    requestStop(dir, "finish");
    expect(said()).toBe("cancel");
    fs.rmSync(path.join(dir, STOP_FILE));
    requestStop(dir, "finish");
    requestStop(dir, "pause");
    expect(said()).toBe("finish");
  });

  it("reads an empty file as a cancel and a word it does not know as unknown", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pause-stop-"));
    expect(stopModeOf(dir)).toBeUndefined();
    fs.writeFileSync(path.join(dir, STOP_FILE), "");
    expect(stopModeOf(dir)).toBe("cancel");
    fs.writeFileSync(path.join(dir, STOP_FILE), "pause\n");
    expect(stopModeOf(dir)).toBe("pause");
    fs.writeFileSync(path.join(dir, STOP_FILE), "later");
    expect(stopModeOf(dir)).toBe("unknown");
  });
});

describe("pause and resume, through the built worker", () => {
  /** Start a job whose first item is saved and whose second is half way, then pause it. */
  async function pausedHalfWay(name: string) {
    const { dir } = await startJob(env, video(name));
    await waitFor(() => logLines().includes("item1.mp4 from 0"));
    go(name, "go1");
    await waitFor(() => logLines().some((l) => l.startsWith("item2")) && stateOf(dir)?.savedCount === 1);
    expect(await pauseJob(dir)).toBe("paused");
    return dir;
  }

  it("pauses with the partial file kept and no result, and a resume finishes it counting both runs' files", async () => {
    const dir = await pausedHalfWay("a");
    expect(await jobLiveness(readJob(dir)!)).toBe("paused");
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(leftIn("a")).toEqual(["item1.mp4", "item2.mp4.part"]);
    const state = stateOf(dir)!;
    expect(state.cleanup.destinations).toEqual([path.join(out("a"), "item1.mp4"), path.join(out("a"), "item2.mp4")]);
    expect(state.children).toEqual([]);
    // The worker has gone, and nothing starts the paused job by itself.
    expect(await isSameProcess(state.worker)).not.toBe("same");
    expect(canPause(readJob(dir)!, "paused")).toBe(false);

    await resumeJob(env, dir);
    // A new run, which goes on from the part the first one wrote.
    await waitFor(() => logLines().includes("item2.mp4 from 10"));
    expect(has(dir, PAUSED_FILE)).toBe(false);
    go("a", "go2");
    const result = await watchJob(dir, {});
    expect(result.outcome.ok).toBe(true);
    expect(result.savedCount).toBe(2);
    expect(leftIn("a")).toEqual(["item1.mp4", "item2.mp4"]);
    expect(fs.readFileSync(path.join(out("a"), "item2.mp4"), "utf8")).toBe("01234567890123456789");
    expect(logLines().filter((l) => l.startsWith("start"))).toEqual(["start a", "start a"]);
  }, 40000);

  it("removes the partial files of a paused job that is stopped, and keeps the saved ones", async () => {
    const dir = await pausedHalfWay("a");
    const result = await stopJob(dir, { graceMs: 2000 });
    expect(result.outcome).toEqual({ ok: false, error: { name: "AbortError", message: "aborted" } });
    expect(result.savedCount).toBe(1);
    expect(leftIn("a")).toEqual(["item1.mp4"]);
    // Nothing starts it again.
    await resumeJob(env, dir).catch(() => undefined);
    expect(await jobLiveness(readJob(dir)!)).toBe("finished");
  }, 40000);

  it("removes what both runs left when a resumed job is stopped", async () => {
    process.env.TOOL_TAG = "-first";
    const dir = await pausedHalfWay("a");
    process.env.TOOL_TAG = "-second";
    await resumeJob(env, dir);
    await waitFor(() => logLines().includes("item2-second.mp4 from 0"));
    await waitFor(() => stateOf(dir)?.cleanup.destinations.includes(path.join(out("a"), "item2-second.mp4")));
    const result = await stopJob(dir, { graceMs: 5000 });
    expect(result.outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(leftIn("a")).toEqual(["item1.mp4"]);
  }, 40000);

  it("holds a waiting job, which starts only once resumed", async () => {
    const capped = { ...env, maxAtOnce: 1 };
    const first = await startJob(capped, video("a", gate));
    const second = await startJob(capped, video("b", gate));
    expect(await jobLiveness(readJob(second.dir)!)).toBe("queued");
    expect(canPause(readJob(second.dir)!, "queued")).toBe(true);
    expect(await pauseJob(second.dir)).toBe("paused");
    expect(has(second.dir, QUEUED_FILE)).toBe(false);
    // Its start is claimed by the pause, as a pump claims one: nothing can start it until a resume.
    expect(has(second.dir, STARTED_FILE)).toBe(true);
    expect(await startQueuedNow(second.dir)).toBe(false);
    expect(await jobLiveness(readJob(second.dir)!)).toBe("paused");
    await waitFor(() => logLines().includes("start a"));
    go("a", "go");
    await watchJob(first.dir, {});
    // The first worker pumped on its way out and left the held job alone.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(logLines()).not.toContain("start b");
    expect(await jobLiveness(readJob(second.dir)!)).toBe("paused");

    await resumeJob(capped, second.dir);
    await waitFor(() => logLines().includes("start b"));
    go("b", "go");
    expect((await watchJob(second.dir, {})).outcome.ok).toBe(true);
  }, 40000);

  it("pauses a waiting job once whoever wins its start, with at most one worker", async () => {
    for (const name of ["r1", "r2", "r3", "r4"]) {
      const capped = { ...env, maxAtOnce: 1 };
      const holder = await startJob(capped, video(`${name}-holder`, gate));
      const { dir } = await startJob(capped, video(name));
      expect(await jobLiveness(readJob(dir)!)).toBe("queued");
      // Odd rounds race the two; even ones start the worker first and pause it before it has come up.
      const said =
        name === "r1" || name === "r3"
          ? (await Promise.all([pauseJob(dir, { graceMs: 8000 }), startQueuedNow(dir)]))[0]
          : await startQueuedNow(dir).then((started) => {
              expect(started).toBe(true);
              return pauseJob(dir, { graceMs: 8000 });
            });
      expect(said).toBe("paused");
      // A worker that started went away again, with the job paused and without a result.
      expect(await jobLiveness(readJob(dir)!)).toBe("paused");
      expect(has(dir, RESULT_FILE)).toBe(false);
      expect(logLines().filter((l) => l === `start ${name}`).length).toBeLessThanOrEqual(1);
      go(`${name}-holder`, "go");
      await watchJob(holder.dir, {});
    }
  }, 90000);

  it("stops a waiting job without a worker, also while something starts it", async () => {
    const capped = { ...env, maxAtOnce: 1 };
    const holder = await startJob(capped, video("holder", gate));
    const waiting = await startJob(capped, video("w"));
    const result = await stopJob(waiting.dir, { graceMs: 2000 });
    expect(result.outcome).toEqual({ ok: false, error: { name: "AbortError", message: "aborted" } });
    expect(has(waiting.dir, STARTED_FILE)).toBe(true);
    expect(await startQueuedNow(waiting.dir)).toBe(false);

    const raced = await startJob(capped, video("x"));
    const [stopped] = await Promise.all([stopJob(raced.dir, { graceMs: 8000 }), startQueuedNow(raced.dir)]);
    expect(stopped.outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    // A worker that did start leaves through its own stop: nothing it wrote is left.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(leftIn("x")).toEqual([]);
    go("holder", "go");
    await watchJob(holder.dir, {});
  }, 40000);

  it("ends a worker that does not answer a pause, keeping the files and putting the pictures back", async () => {
    const dir = handMade("stuck", { markers: ["started"] });
    const folder = out("stuck");
    const part = path.join(folder, "Clip (a).f137.mp4");
    fs.writeFileSync(`${part}.part`, "half");
    const picture = path.join(folder, "Clip (a).webp");
    const keep = path.join(folder, ".k-0.keep");
    fs.writeFileSync(keep, "mine");
    const kept = fs.statSync(keep);
    // The cover yt-dlp wrote over the picture.
    fs.writeFileSync(picture, "cover!");
    const stuck = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => undefined); setInterval(() => {}, 1000)"], {
      detached: true,
      stdio: "ignore",
    });
    const pid = await waitFor(() => stuck.pid);
    const worker = { pid, startedAt: (await processStartTime(pid)) ?? "" };
    expect(worker.startedAt).not.toBe("");
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      schema: 1,
      runId: "stuck",
      worker,
      heartbeatAt: Date.now(),
      snapshot: { kind: "video", url: "https://stuck.example/watch", folder, status: "running" },
      savedCount: 0,
      children: [],
      cleanup: {
        destinations: [part],
        mergeTargets: [],
        extras: [picture],
        touched: [picture],
        shield: [{ file: picture, keep, size: kept.size, mtimeMs: kept.mtimeMs }],
      },
    });
    expect(await pauseJob(dir, { graceMs: 300 })).toBe("paused");
    expect(await isSameProcess(worker)).toBe("different");
    expect(fs.readFileSync(picture, "utf8")).toBe("mine");
    expect(fs.existsSync(keep)).toBe(false);
    expect(fs.readFileSync(`${part}.part`, "utf8")).toBe("half");
    expect(stateOf(dir)!.cleanup).toEqual({ destinations: [part], mergeTargets: [], extras: [], touched: [], shield: [] });
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(await jobLiveness(readJob(dir)!)).toBe("paused");
  }, 30000);
});

describe("a worker that died", () => {
  it("is paused from its last state when a pause was asked of it, and interrupted as before otherwise", async () => {
    const state = (name: string) => ({
      schema: 1,
      runId: name,
      worker: { pid: 999_999, startedAt: "gone" },
      heartbeatAt: Date.now() - 60_000,
      snapshot: { kind: "video", url: `https://${name}.example/watch`, folder: out(name), status: "running" },
      savedCount: 0,
      children: [],
      cleanup: {
        destinations: [path.join(out(name), "Clip.mp4")],
        mergeTargets: [],
        extras: [],
        touched: [],
        shield: [],
      },
    });
    const asked = handMade("asked", { markers: ["started"] });
    writeJsonAtomic(path.join(asked, STARTED_FILE), { schema: 1, at: Date.now() - 120_000 });
    writeJsonAtomic(path.join(asked, STATE_FILE), state("asked"));
    fs.writeFileSync(path.join(out("asked"), "Clip.mp4.part"), "half");
    requestStop(asked, "pause");
    const crashed = handMade("crashed", { markers: ["started"] });
    writeJsonAtomic(path.join(crashed, STARTED_FILE), { schema: 1, at: Date.now() - 120_000 });
    writeJsonAtomic(path.join(crashed, STATE_FILE), state("crashed"));
    fs.writeFileSync(path.join(out("crashed"), "Clip.mp4.part"), "half");
    await settleFinishedJobs(env);
    expect(await jobLiveness(readJob(asked)!)).toBe("paused");
    expect(fs.existsSync(path.join(out("asked"), "Clip.mp4.part"))).toBe(true);
    expect(has(asked, RESULT_FILE)).toBe(false);
    expect(readJob(crashed)!.result?.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError" } });
    expect(fs.existsSync(path.join(out("crashed"), "Clip.mp4.part"))).toBe(false);
  });

  it("keeps a custom name's cover folder named when paused from its last state, and a crash's cleanup empties it", async () => {
    const withFolder = (name: string) => {
      const own = path.join(out(name), ".the-downloader-0123456789ab");
      fs.mkdirSync(own, { recursive: true });
      fs.writeFileSync(path.join(own, "Clip.mp4.part"), "half");
      fs.writeFileSync(path.join(own, "Done.mp4"), "whole");
      fs.writeFileSync(path.join(own, "x.cover.jpg"), "cover");
      return {
        schema: 1,
        runId: name,
        worker: { pid: 999_999, startedAt: "gone" },
        heartbeatAt: Date.now() - 60_000,
        snapshot: { kind: "video", url: `https://${name}.example/watch`, folder: out(name), status: "running" },
        savedCount: 0,
        children: [],
        cleanup: {
          destinations: [path.join(own, "Done.mp4")],
          mergeTargets: [],
          extras: [path.join(own, "x.cover.jpg")],
          touched: [],
          shield: [],
          coverFolder: own,
          finished: [path.join(own, "Done.mp4")],
        },
      };
    };
    const asked = handMade("asked", { markers: ["started"] });
    writeJsonAtomic(path.join(asked, STARTED_FILE), { schema: 1, at: Date.now() - 120_000 });
    writeJsonAtomic(path.join(asked, STATE_FILE), withFolder("asked"));
    requestStop(asked, "pause");
    const crashed = handMade("crashed", { markers: ["started"] });
    writeJsonAtomic(path.join(crashed, STARTED_FILE), { schema: 1, at: Date.now() - 120_000 });
    writeJsonAtomic(path.join(crashed, STATE_FILE), withFolder("crashed"));
    await settleFinishedJobs(env);
    expect(await jobLiveness(readJob(asked)!)).toBe("paused");
    const own = path.join(out("asked"), ".the-downloader-0123456789ab");
    expect(stateOf(asked)!.cleanup).toMatchObject({ coverFolder: own, finished: [path.join(own, "Done.mp4")] });
    expect(fs.readdirSync(own).sort()).toEqual(["Clip.mp4.part", "Done.mp4"]);
    expect(readJob(crashed)!.result?.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError" } });
    expect(leftIn("crashed")).toEqual(["Done.mp4"]);
    await stopJob(asked, { graceMs: 2000 });
    expect(leftIn("asked")).toEqual(["Done.mp4"]);
  });
});

describe("a watcher of a paused job", () => {
  it("rejects with PausedJobError when asked to, and waits otherwise", async () => {
    const dir = handMade("p", { markers: ["started", "paused"] });
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      schema: 1,
      runId: "p",
      worker: { pid: 1, startedAt: "" },
      heartbeatAt: Date.now() - 60_000,
      snapshot: { kind: "video", url: "https://p.example/watch", folder: out("p"), status: "running" },
      savedCount: 2,
      children: [],
      cleanup: { destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] },
    });
    const error = await watchJob(dir, { whenPaused: "reject" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PausedJobError);
    expect(error).toMatchObject({ runId: "p", dir, savedCount: 2, message: "This download is paused." });
    const leave = new AbortController();
    const waiting = watchJob(dir, { signal: leave.signal, whenPaused: "wait" });
    setTimeout(() => leave.abort(), 600);
    await expect(waiting).rejects.toBeInstanceOf(AbortError);
    // Neither touched the job: it is still paused, and not settled as a dead one.
    expect(await jobLiveness(readJob(dir)!)).toBe("paused");
    expect(has(dir, RESULT_FILE)).toBe(false);
  });

  it("lets a command's own download reject on a pause, with nothing claimed", async () => {
    const running = runBackgroundJob(env, video("a") as Extract<NewJob, { kind: "video" }>, { whenPaused: "reject" });
    const dir = await waitFor(() => listJobs(env.jobsRoot)[0]?.dir);
    await waitFor(() => logLines().includes("item1.mp4 from 0"));
    go("a", "go1");
    await waitFor(() => stateOf(dir)?.savedCount === 1);
    const [error, said] = await Promise.all([running.catch((e: unknown) => e), pauseJob(dir)]);
    expect(said).toBe("paused");
    expect(error).toBeInstanceOf(PausedJobError);
    expect(error).toMatchObject({ dir, savedCount: 1 });
    await resumeJob(env, dir);
    go("a", "go2");
    // Finished after the resume, with nobody watching: the result waits for whoever settles it.
    await waitFor(() => resultOf(dir), 15_000);
    expect(resultOf(dir)!.savedCount).toBe(2);
  }, 40000);
});

describe("what cannot be paused", () => {
  it("refuses a recording and a running page, and holds a waiting page", async () => {
    const live = handMade("live", { markers: ["started"], live: true });
    await expect(pauseJob(live)).rejects.toBeInstanceOf(NotPausableError);
    await expect(pauseJob(live)).rejects.toThrow("This download can't be paused.");
    expect(canPause(readJob(live)!, "running")).toBe(false);
    expect(canPause(readJob(live)!, "queued")).toBe(false);
    expect(fs.existsSync(path.join(live, STOP_FILE))).toBe(false);

    const page = handMade("page", { markers: ["started"], kind: "website" });
    expect(canPause(readJob(page)!, "running")).toBe(false);
    await expect(pauseJob(page)).rejects.toBeInstanceOf(NotPausableError);
    expect(fs.existsSync(path.join(page, STOP_FILE))).toBe(false);

    const waitingPage = handMade("waiting-page", { kind: "website" });
    expect(canPause(readJob(waitingPage)!, "queued")).toBe(true);
    expect(await pauseJob(waitingPage)).toBe("paused");
    expect(await jobLiveness(readJob(waitingPage)!)).toBe("paused");
  });
});

describe("a site that refused", () => {
  it("holds the jobs waiting for that site, and no other", async () => {
    const capped = { ...env, maxAtOnce: 1 };
    process.env.FAKE_STDERR = "ERROR: [generic] a: HTTP Error 429: Too Many Requests";
    process.env.FAKE_EXIT = "1";
    process.env.FAKE_HANG_MS = "1500";
    const blocked = await startJob(capped, video("a", FAKE));
    const same = handMade("same", { url: "https://a.example/other" });
    const other = handMade("other", { url: "https://b.example/watch" });
    await watchJob(blocked.dir, {});
    // The worker held the site's waiting job before it moved the queue, which then started the other site's.
    await waitFor(() => logLines().includes("worker other"));
    expect(await jobLiveness(readJob(same)!)).toBe("paused");
    expect(readJob(same)!.paused).toMatchObject({ reason: "blocked" });
    expect(logLines()).not.toContain("worker same");
  }, 30000);

  it("holds only waiting jobs, never a running one or a recording", async () => {
    const waiting = handMade("w1", { url: "https://s.example/1" });
    const running = handMade("r1", { url: "https://s.example/2", markers: ["started"] });
    const live = handMade("l1", { url: "https://s.example/3", markers: ["started"], live: true });
    const elsewhere = handMade("e1", { url: "https://t.example/1" });
    expect(await pauseQueuedForSite(env.jobsRoot, "s.example")).toBe(1);
    expect(await jobLiveness(readJob(waiting)!)).toBe("paused");
    expect(has(running, PAUSED_FILE)).toBe(false);
    expect(has(running, STOP_FILE)).toBe(false);
    expect(has(live, PAUSED_FILE)).toBe(false);
    expect(await jobLiveness(readJob(elsewhere)!)).toBe("queued");
    expect(await pauseQueuedForSite(env.jobsRoot, "")).toBe(0);
  });
});

const quiet = { notify: async () => undefined };
const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What resumeJob leaves for a worker run in this process (no pump: this process is the worker). */
function resumeByHand(dir: string) {
  fs.rmSync(path.join(dir, STOP_FILE), { force: true });
  fs.rmSync(path.join(dir, PAUSED_FILE), { force: true });
}

describe("a resumed list with a per-run limit", () => {
  /** A list of ten capped at five, with its archive, run by the capped tool in this process. */
  function cappedJob() {
    const { dir, folder } = inProcessJob({ list: true, binaryPath: capped });
    const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    const archive = `${folder}.archive`;
    writeJsonAtomic(path.join(dir, JOB_FILE), {
      ...spec,
      options: { ...spec.options, playlist: { maxItems: 5 }, downloadArchive: archive },
    });
    process.env.CAP_LOG = `${folder}.log`;
    const starts = () => fs.readFileSync(`${folder}.log`, "utf8").trim().split("\n");
    const videos = () => fs.readdirSync(folder).filter((f) => f.endsWith(".mp4"));
    return { dir, folder, starts, videos };
  }

  /** Run it until `n` videos are saved, pause it there, and leave it as a resume does. */
  async function pauseAfter(dir: string, n: number) {
    process.env.CAP_HOLD_AFTER = String(n);
    const pausing = (async () => {
      await waitFor(() => stateOf(dir)?.savedCount === n);
      requestStop(dir, "pause");
    })();
    await runJob(dir, quiet);
    await pausing;
    expect(has(dir, PAUSED_FILE)).toBe(true);
    delete process.env.CAP_HOLD_AFTER;
    resumeByHand(dir);
  }

  it("takes only what is left of the limit, so the job saves what was asked and no more", async () => {
    const { dir, starts, videos } = cappedJob();
    await pauseAfter(dir, 2);
    await runJob(dir, quiet);
    expect(starts()).toEqual(["start 5", "start 3"]);
    expect(videos().sort()).toEqual(["v1.mp4", "v2.mp4", "v3.mp4", "v4.mp4", "v5.mp4"]);
    const result = resultOf(dir)!;
    expect(result.outcome.ok).toBe(true);
    expect(result.savedCount).toBe(5);
  }, 30000);

  it("ends at once as a list that reached its limit when the paused run saved all of it", async () => {
    const { dir, folder, starts, videos } = cappedJob();
    await pauseAfter(dir, 5);
    await runJob(dir, quiet);
    // No second run of the tool, and no sixth video.
    expect(starts()).toEqual(["start 5"]);
    expect(videos()).toHaveLength(5);
    const result = resultOf(dir)!;
    expect(result.savedCount).toBe(5);
    expect(result.outcome).toMatchObject({ ok: true, value: { more: true, filePath: path.join(folder, "v5.mp4") } });
    const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    expect(describeJobOutcome(spec, result)).toMatchObject({
      status: "done",
      title: "Playlist Downloaded",
      message: "5 videos saved. Download it again for the next ones.",
    });
  }, 30000);
});

describe("a resumed single video whose file the paused run saved", () => {
  it("is a plain download of that file, with no list's next ones", async () => {
    // A batch's one video: capped at one, with an archive, and no list.
    const { dir, folder } = inProcessJob({ list: false, binaryPath: capped });
    const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    writeJsonAtomic(path.join(dir, JOB_FILE), {
      ...spec,
      options: { ...spec.options, playlist: { maxItems: 1 }, downloadArchive: `${folder}.archive` },
    });
    process.env.CAP_LOG = `${folder}.log`;
    process.env.CAP_HOLD_AFTER = "1";
    const pausing = (async () => {
      await waitFor(() => stateOf(dir)?.savedCount === 1);
      requestStop(dir, "pause");
    })();
    await runJob(dir, quiet);
    await pausing;
    delete process.env.CAP_HOLD_AFTER;
    expect(has(dir, PAUSED_FILE)).toBe(true);
    resumeByHand(dir);
    await runJob(dir, quiet);
    // No second run of the tool.
    expect(fs.readFileSync(`${folder}.log`, "utf8").trim().split("\n")).toEqual(["start 1"]);
    const result = resultOf(dir)!;
    const file = path.join(folder, "v1.mp4");
    expect(result.outcome).toEqual({ ok: true, value: { filePath: file, files: [file] } });
    const ended = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    expect(describeJobOutcome(ended, result)).toMatchObject({
      status: "done",
      title: "Downloaded",
      message: "v1.mp4",
      filePath: file,
    });
  }, 30000);
});

describe("a file saved as the pause came", () => {
  it("is counted once when the resumed run reports it again", async () => {
    const { dir, folder } = inProcessJob({ list: true });
    const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE))!;
    writeJsonAtomic(path.join(dir, JOB_FILE), { ...spec, options: { ...spec.options, playlist: {} } });
    const first = path.join(folder, "A (a).mp4");
    const stream = path.join(folder, "B (b).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([first, `${stream}.part`]);
    process.env.FAKE_STDOUT = [`THE-DOWNLOADER-FILEPATH:${first}`, `[download] Destination: ${stream}`].join("\n");
    process.env.FAKE_HANG_MS = "30000";
    const pausing = (async () => {
      await waitFor(() => stateOf(dir)?.cleanup.destinations.length && stateOf(dir)?.savedCount === 1);
      requestStop(dir, "pause");
    })();
    await runJob(dir, quiet);
    await pausing;
    expect(stateOf(dir)!.savedFiles).toEqual([first]);

    resumeByHand(dir);
    // yt-dlp meets the first file on disk and reports it again, then saves the second.
    const second = path.join(folder, "B (b).mp4");
    process.env.FAKE_TOUCH = JSON.stringify([second]);
    process.env.FAKE_STDOUT = [`THE-DOWNLOADER-FILEPATH:${first}`, `THE-DOWNLOADER-FILEPATH:${second}`].join("\n");
    process.env.FAKE_HANG_MS = "0";
    await runJob(dir, quiet);
    expect(resultOf(dir)!.savedCount).toBe(2);
    expect(stateOf(dir)!.savedFiles).toEqual([first, second]);
  }, 20000);
});

describe("a site that refused, as its worker ends", () => {
  it("holds the site's waiting jobs before the result, so a pump while it notifies starts none", async () => {
    const folder = out("blocked");
    fs.mkdirSync(folder, { recursive: true });
    const dir = createJobDir(env.jobsRoot, "blocked");
    const url = "https://www.a.example/watch";
    const spec: VideoJobSpec = {
      schema: 1,
      runId: "blocked",
      key: "blocked",
      kind: "video",
      createdAt: Date.now(),
      init: { kind: "video", url, folder, title: "Clip" },
      binaryPath: FAKE,
      options: { url, format: "best#mp4", outputTemplate: path.join(folder, "%(title)s.%(ext)s"), ffmpegPath: "ffmpeg" },
      list: false,
      noun: "video",
      verb: "Download",
      notify: true,
    };
    writeJsonAtomic(path.join(dir, JOB_FILE), spec);
    // Another host of the same site, and another site.
    const same = handMade("same", { url: "https://vm.a.example/other" });
    handMade("other", { url: "https://b.example/watch" });
    process.env.FAKE_STDERR = "ERROR: [generic] a: HTTP Error 429: Too Many Requests";
    process.env.FAKE_EXIT = "1";
    let resultThere = false;
    let sameThen: Liveness | undefined;
    const end = await runJob(dir, {
      notify: async () => {
        // The result is out, so the slot reads as free: a pump of anyone's now must not start the site's next job.
        resultThere = has(dir, RESULT_FILE);
        sameThen = await jobLiveness(readJob(same)!);
        await pumpQueue({ jobsRoot: env.jobsRoot });
      },
    });
    expect(end).toEqual({ blockedSite: "a.example" });
    expect(resultThere).toBe(true);
    expect(sameThen).toBe("paused");
    await waitFor(() => logLines().includes("worker other"));
    await sleepMs(300);
    expect(logLines()).not.toContain("worker same");
    expect(readJob(same)!.paused).toMatchObject({ reason: "blocked" });
  }, 20000);
});

describe("a worker that crashes", () => {
  it("holds a refusing site's waiting jobs and moves the queue before it exits", async () => {
    const dir = handMade("crashed", { url: "https://a.example/watch", markers: ["started"] });
    writeJsonAtomic(path.join(dir, RESULT_FILE), {
      schema: 1,
      runId: "crashed",
      finishedAt: Date.now(),
      savedCount: 0,
      outcome: { ok: false, error: { name: "Error", message: "ERROR: [generic] a: HTTP Error 429: Too Many Requests" } },
      snapshot: { kind: "video", url: "https://a.example/watch", folder: out("crashed"), status: "running" },
    });
    const same = handMade("same", { url: "https://www.a.example/other" });
    handMade("other", { url: "https://b.example/watch" });
    const exits: number[] = [];
    const logged: unknown[] = [];
    const { fail } = workerExit({ dir, log: (e) => logged.push(e), exit: (code) => exits.push(code) });
    expect(() => fail(new Error("boom"))).not.toThrow();
    await waitFor(() => exits.length > 0);
    expect(exits).toEqual([2]);
    expect(logged).toHaveLength(1);
    expect(readJob(same)!.paused).toMatchObject({ reason: "blocked" });
    await waitFor(() => logLines().includes("worker other"));
    expect(logLines()).not.toContain("worker same");
  }, 20000);
});

describe("two pauses of a dead worker at once", () => {
  it("put a shielded picture back once, and the second removes nothing", async () => {
    const dir = handMade("dead", { markers: ["started"] });
    writeJsonAtomic(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now() - 120_000 });
    const folder = out("dead");
    const part = path.join(folder, "Clip (a).f137.mp4");
    fs.writeFileSync(`${part}.part`, "half");
    const picture = path.join(folder, "Clip (a).webp");
    const keep = path.join(folder, ".k-0.keep");
    fs.writeFileSync(keep, "mine");
    const kept = fs.statSync(keep);
    fs.writeFileSync(picture, "cover!");
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      schema: 1,
      runId: "dead",
      worker: { pid: 999_999, startedAt: "gone" },
      heartbeatAt: Date.now() - 60_000,
      snapshot: { kind: "video", url: "https://dead.example/watch", folder, status: "running" },
      savedCount: 0,
      children: [],
      cleanup: {
        destinations: [part],
        mergeTargets: [],
        extras: [picture],
        touched: [picture],
        shield: [{ file: picture, keep, size: kept.size, mtimeMs: kept.mtimeMs }],
      },
    });
    requestStop(dir, "pause");
    const job = readJob(dir)!;
    await Promise.all([reconcileDeadJob(job), reconcileDeadJob(job), pauseJob(dir, { graceMs: 0 })]);
    expect(fs.readFileSync(picture, "utf8")).toBe("mine");
    expect(fs.existsSync(keep)).toBe(false);
    expect(fs.readFileSync(`${part}.part`, "utf8")).toBe("half");
    expect(await jobLiveness(readJob(dir)!)).toBe("paused");
    expect(stateOf(dir)!.cleanup).toEqual({ destinations: [part], mergeTargets: [], extras: [], touched: [], shield: [] });
    // Every claim taken on the way was released: a claim keeps its name and gains `.done`.
    const claims = fs.readdirSync(dir).filter((name) => /^pausing\.\d+$/.test(name));
    expect(claims.length).toBeGreaterThan(0);
    expect(claims.every((name) => has(dir, `${name}.done`))).toBe(true);
  });
});

describe("a pause of a worker that does not answer, with its tools", () => {
  it("ends the worker and its recorded tools before it puts the pictures back", async () => {
    const dir = handMade("stuck2", { markers: ["started"] });
    const folder = out("stuck2");
    const part = path.join(folder, "Clip (a).f137.mp4");
    fs.writeFileSync(`${part}.part`, "half");
    const picture = path.join(folder, "Clip (a).webp");
    const keep = path.join(folder, ".k-0.keep");
    fs.writeFileSync(keep, "mine");
    const kept = fs.statSync(keep);
    fs.writeFileSync(picture, "cover!");
    const stubborn = () =>
      spawn(process.execPath, ["-e", "process.on('SIGTERM', () => undefined); setInterval(() => {}, 1000)"], {
        detached: true,
        stdio: "ignore",
      });
    const refs: { pid: number; startedAt: string }[] = [];
    for (const child of [stubborn(), stubborn()]) {
      const pid = await waitFor(() => child.pid);
      refs.push({ pid, startedAt: (await processStartTime(pid)) ?? "" });
    }
    const [worker, tool] = refs;
    expect(worker.startedAt).not.toBe("");
    expect(tool.startedAt).not.toBe("");
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      schema: 1,
      runId: "stuck2",
      worker,
      heartbeatAt: Date.now(),
      snapshot: { kind: "video", url: "https://stuck2.example/watch", folder, status: "running" },
      savedCount: 0,
      children: [tool],
      cleanup: {
        destinations: [part],
        mergeTargets: [],
        extras: [picture],
        touched: [picture],
        shield: [{ file: picture, keep, size: kept.size, mtimeMs: kept.mtimeMs }],
      },
    });
    expect(await pauseJob(dir, { graceMs: 300 })).toBe("paused");
    expect(await isSameProcess(worker)).toBe("different");
    expect(await isSameProcess(tool)).toBe("different");
    expect(fs.readFileSync(picture, "utf8")).toBe("mine");
    expect(fs.existsSync(keep)).toBe(false);
    expect(fs.readFileSync(`${part}.part`, "utf8")).toBe("half");
    expect(stateOf(dir)!.children).toEqual([]);
    expect(has(dir, RESULT_FILE)).toBe(false);
  }, 30000);
});

describe("a worker whose start is over", () => {
  it("leaves at once, running and writing nothing, when the job was started again for another run", async () => {
    const { dir, folder } = inProcessJob();
    writeJsonAtomic(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now(), run: "new" } satisfies MarkerFile);
    process.env.FAKE_TOUCH = JSON.stringify([path.join(folder, "touched")]);
    requestStop(dir, "pause");
    expect(await runJob(dir, { ...quiet, run: "old" })).toEqual({});
    expect(has(dir, STATE_FILE)).toBe(false);
    expect(has(dir, RESULT_FILE)).toBe(false);
    // Not even the pause asked of the newer run is marked by it.
    expect(has(dir, PAUSED_FILE)).toBe(false);
    expect(fs.readdirSync(folder)).toEqual([]);
  });

  it("ends its tool and leaves the files, the state and the result to the newer run when that one takes over", async () => {
    const { dir, folder } = inProcessJob();
    writeJsonAtomic(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now(), run: "r1" } satisfies MarkerFile);
    const stream = path.join(folder, "Clip (a).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    const running = runJob(dir, { ...quiet, run: "r1" });
    await waitFor(() => stateOf(dir)?.cleanup.destinations.length);
    writeJsonAtomic(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now(), run: "r2" } satisfies MarkerFile);
    const started = Date.now();
    expect(await running).toEqual({});
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(has(dir, RESULT_FILE)).toBe(false);
    expect(has(dir, PAUSED_FILE)).toBe(false);
    expect(fs.existsSync(`${stream}.part`)).toBe(true);
    // Its last state still names the run's files: no final state of its own was written over the newer run's.
    expect(stateOf(dir)!.cleanup.destinations).toEqual([stream]);
  }, 20000);

  it("lets one of two resumes at once go on, with one worker", async () => {
    const dir = handMade("twice", { markers: ["started", "paused"] });
    requestStop(dir, "pause");
    const settled = await Promise.allSettled([resumeJob(env, dir), resumeJob(env, dir)]);
    expect(settled.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(settled.find((r) => r.status === "rejected")).toMatchObject({
      reason: { message: "This download is not paused." },
    });
    await waitFor(() => logLines().includes("worker twice"));
    await sleepMs(1000);
    expect(logLines().filter((l) => l === "worker twice")).toHaveLength(1);
    // Started by name, and no longer paused or being resumed.
    expect(readJson<MarkerFile>(path.join(dir, STARTED_FILE))!.run).toEqual(expect.any(String));
    expect(has(dir, RESUMING_FILE)).toBe(false);
    expect(has(dir, PAUSED_FILE)).toBe(false);
    expect(has(dir, STOP_FILE)).toBe(false);
  }, 20000);
});

describe("a stale resume claim", () => {
  it("is taken over by only one of two resumes that judged it stale at once", () => {
    const dir = handMade("stale", { markers: ["started"] });
    // A resume that died part way left its claim (under the plain name earlier versions used).
    writeJsonAtomic(path.join(dir, RESUMING_FILE), { schema: 1, at: Date.now(), reason: "user" });
    // Both look half a minute later, when the claim is stale.
    const later = () => Date.now() + 60_000;
    const realStat = fs.statSync;
    let other: string | undefined;
    let inside = false;
    // Another command takes the claim over between this resume's look at it and its move of it.
    const spy = vi.spyOn(fs, "statSync").mockImplementation(((file: fs.PathLike, opts?: fs.StatSyncOptions) => {
      const stat = realStat(file, opts as never);
      if (!inside && typeof file === "string" && path.basename(file) === RESUMING_FILE) {
        inside = true;
        other = takeResume(dir, later);
      }
      return stat;
    }) as typeof fs.statSync);
    let mine: string | undefined;
    try {
      mine = takeResume(dir, later);
    } finally {
      spy.mockRestore();
    }
    expect(other).toEqual(expect.any(String));
    expect(mine).toBeUndefined();
    // The other command's claim is where it put it.
    expect(fs.existsSync(other!)).toBe(true);
  });
});

describe("a pause that catches a job still being started", () => {
  it("holds it as a waiting job once it lands in the queue, without waiting for a slot", async () => {
    // Inside another command's start: no marker yet, which reads as running for a moment.
    const dir = handMade("landing", { markers: [] });
    expect(await jobLiveness(readJob(dir)!)).toBe("running");
    const pausing = pauseJob(dir, { graceMs: 60_000 });
    await sleepMs(300);
    // The start found no free slot and queued it.
    writeJsonAtomic(path.join(dir, QUEUED_FILE), { schema: 1, at: Date.now() } satisfies MarkerFile);
    const said = await Promise.race([pausing, sleepMs(5000).then(() => "still waiting")]);
    expect(said).toBe("paused");
    expect(await jobLiveness(readJob(dir)!)).toBe("paused");
    expect(has(dir, QUEUED_FILE)).toBe(false);
    expect(has(dir, STARTED_FILE)).toBe(true);
    expect(logLines()).not.toContain("worker landing");
  }, 20000);
});

describe("a cancel of a dead job that a pause is putting back", () => {
  function deadWithPicture(name: string) {
    const dir = handMade(name, { markers: ["started"] });
    writeJsonAtomic(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now() - 120_000 });
    const folder = out(name);
    const part = path.join(folder, "Clip (a).f137.mp4");
    fs.writeFileSync(`${part}.part`, "half");
    const picture = path.join(folder, "Clip (a).webp");
    // The pause has just put the person's picture back under its name; the state still names it as the cover.
    fs.writeFileSync(picture, "mine");
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      schema: 1,
      runId: name,
      worker: { pid: 999_999, startedAt: "gone" },
      heartbeatAt: Date.now() - 60_000,
      snapshot: { kind: "video", url: `https://${name}.example/watch`, folder, status: "running" },
      savedCount: 0,
      children: [],
      cleanup: { destinations: [part], mergeTargets: [], extras: [picture], touched: [picture], shield: [] },
    });
    // The cancel replaced the pause in the stop file.
    requestStop(dir, "cancel");
    return { dir, picture, part };
  }

  it("waits for the pause's claim, and then leaves the paused job to the stop", async () => {
    const { dir, picture } = deadWithPicture("racing");
    // The pause holds its claim (see claimWithoutWorker).
    writeJsonAtomic(path.join(dir, "pausing.1"), { schema: 1, at: Date.now() } satisfies MarkerFile);
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    expect(fs.readFileSync(picture, "utf8")).toBe("mine");
    expect(has(dir, RESULT_FILE)).toBe(false);
    // The pause ends: the job is paused, and a cleanup of a dead job is no longer this one's to do.
    writeJsonAtomic(path.join(dir, PAUSED_FILE), { schema: 1, at: Date.now(), reason: "user" } satisfies PausedMarker);
    writeJsonAtomic(path.join(dir, "pausing.1.done"), { schema: 1, at: Date.now() } satisfies MarkerFile);
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    expect(fs.readFileSync(picture, "utf8")).toBe("mine");
    expect(has(dir, RESULT_FILE)).toBe(false);
  });

  it("is not blocked by a claim a dead command left", async () => {
    const { dir, part } = deadWithPicture("leftover");
    const claim = path.join(dir, "pausing.1");
    writeJsonAtomic(claim, { schema: 1, at: Date.now() } satisfies MarkerFile);
    const old = (Date.now() - 60_000) / 1000;
    fs.utimesSync(claim, old, old);
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError" } });
    expect(fs.existsSync(`${part}.part`)).toBe(false);
  });
});

describe("a stale claim on a job without a worker", () => {
  it("is taken over by only one of two commands that judged it stale at once", () => {
    const dir = handMade("stale-pause", { markers: ["started"] });
    // A command that died while it paused the job left its claim (the plain name earlier versions used).
    const claim = path.join(dir, "pausing");
    writeJsonAtomic(claim, { schema: 1, at: Date.now() } satisfies MarkerFile);
    const old = (Date.now() - 60_000) / 1000;
    fs.utimesSync(claim, old, old);
    const realStat = fs.statSync;
    let other: (() => void) | undefined;
    let inside = false;
    // Another command takes the claim over between this one's look at it and its own take.
    const spy = vi.spyOn(fs, "statSync").mockImplementation(((file: fs.PathLike, opts?: fs.StatSyncOptions) => {
      const stat = realStat(file, opts as never);
      if (!inside && typeof file === "string" && path.basename(file).startsWith("pausing")) {
        inside = true;
        other = claimWithoutWorker(dir);
      }
      return stat;
    }) as typeof fs.statSync);
    let mine: (() => void) | undefined;
    try {
      mine = claimWithoutWorker(dir);
    } finally {
      spy.mockRestore();
    }
    expect(other).toEqual(expect.any(Function));
    expect(mine).toBeUndefined();
    // Released, the next command takes it at once.
    other!();
    expect(claimWithoutWorker(dir)).toEqual(expect.any(Function));
  });
});
