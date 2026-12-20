// tests/jobs-live.test.ts
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorage } from "@raycast/api";
import { buildWorker } from "../scripts/build-worker.mjs";
import { DownloadSession } from "../src/lib/download-session";
import { loadHistory } from "../src/lib/history";
import { RATE_LIMIT_STORAGE_KEY } from "../src/lib/rate-limit";
import { JobResult, JobState, VideoJobSpec, createJobDir, readJson, writeJsonAtomic } from "../src/lib/jobs/files";
import { isSameProcess } from "../src/lib/jobs/process";
import { EMPTY_CLEANUP, VideoDownloadResult } from "../src/lib/ytdlp";
import {
  INTERRUPTED_MESSAGE,
  JobEnv,
  listJobs,
  readJob,
  reconcileDeadJob,
  requestStop,
  runningRecordings,
  startJob,
  jobSnapshot,
  runVideoJob,
  stopJob,
  watchJob,
} from "../src/lib/jobs/client";
import { describeJobOutcome } from "../src/lib/job-outcome";
import { settleFinishedJobs } from "../src/lib/jobs/settle";
import { runJob } from "../src/worker/run-job";

const LIVE = path.resolve("tests/fixtures/fake-live-ytdlp.mjs");
const STATS = "frame=  {n}0 fps= 15 q=-1.0 size=     {n}00KiB time=00:00:{nn}.00 bitrate= 104.8kbits/s speed=1.0x";

function has(tool: string): boolean {
  try {
    execFileSync(tool, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const tools = has("ffmpeg") && has("ffprobe");
const d = describe.skipIf(!tools);

let workerPath = "";
let env: JobEnv;
let out = "";

beforeAll(async () => {
  workerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-live-worker-")), "download-worker.cjs");
  await buildWorker({ outfile: workerPath });
});

beforeEach(async () => {
  await LocalStorage.clear();
  out = fs.mkdtempSync(path.join(os.tmpdir(), "jobs-live-out-"));
  env = { jobsRoot: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-live-root-")), "jobs"), workerPath };
  fs.mkdirSync(env.jobsRoot, { recursive: true });
});

afterEach(async () => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
  for (const job of listJobs(env.jobsRoot)) {
    if (!job.state) continue;
    for (const ref of [job.state.worker, ...job.state.children]) {
      if (ref.pid === process.pid || (await isSameProcess(ref)) !== "same") continue;
      try {
        process.kill(ref.pid, "SIGCONT");
        process.kill(ref.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }
  if (process.platform !== "win32") {
    for (const folder of [env.jobsRoot, out]) spawnSync("pkill", ["-KILL", "-f", folder]);
  }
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

async function waitFor<T>(fn: () => T | undefined | null | false, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const URL = "https://www.youtube.com/@NASA/live";

/** A live recording's order, for startJob. */
function liveJob(o: { live?: VideoJobSpec["options"]["live"] } = {}) {
  return {
    kind: "video" as const,
    init: { kind: "video" as const, url: URL, folder: out, title: "ISS", format: "144p · MP4" },
    binaryPath: LIVE,
    options: {
      url: URL,
      format: "worst#mp4",
      outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
      ffmpegPath: "ffmpeg",
      live: o.live ?? {},
    },
    live: {
      finish: { ffmpegPath: "ffmpeg", target: { kind: "video" as const, container: "mp4" as const }, title: "ISS" },
      minFreeBytes: 0,
    },
    list: false,
    noun: "video" as const,
    verb: "Download" as const,
    notify: false,
  };
}

/** A from-now recording driven by the fake yt-dlp; see worker-live.test.ts. */
function fromNow(o: { real?: boolean } = {}) {
  const file = path.join(out, "ISS (abc).mp4");
  if (o.real !== false) ts(`${file}.part`);
  else process.env.FAKE_TOUCH = JSON.stringify([`${file}.part`]);
  process.env.FAKE_STDOUT = `[download] Destination: ${file}`;
  process.env.FAKE_TICK = STATS;
  process.env.FAKE_TICKS = "2000";
  process.env.FAKE_TICK_MS = "30";
  process.env.FAKE_INT_RENAME = JSON.stringify([`${file}.part`, file]);
  process.env.FAKE_INT_STDOUT = `THE-DOWNLOADER-FILEPATH:${file}`;
  return file;
}

const recording = (state?: JobState) =>
  state?.live?.phase === "recording" && state.live.leftovers.length > 0 && state.children.length > 0;

/**
 * A dead live job folder, as a worker that crashed mid-recording leaves it: the order (with the worker it is to be
 * finished by), a stale state naming the recording's files, no result.
 */
function deadRecording(o: {
  runId?: string;
  leftovers: string[];
  phase?: "waiting" | "recording" | "finishing";
  worker?: boolean;
  heartbeatAt?: number;
  youtube?: boolean;
  /** Seconds the dead worker last said it had recorded. */
  seconds?: number;
}): string {
  const runId = o.runId ?? "dead-live";
  const dir = createJobDir(env.jobsRoot, runId);
  const createdAt = Date.now() - 60 * 60_000;
  const order = liveJob();
  const spec: VideoJobSpec = {
    ...order,
    live: { ...order.live, ...(o.worker === false ? {} : { worker: { path: workerPath } }) },
    schema: 1,
    runId,
    key: `key-${runId}`,
    createdAt,
  };
  writeJsonAtomic(path.join(dir, "job.json"), spec);
  writeJsonAtomic(path.join(dir, "state.json"), {
    schema: 1,
    runId,
    worker: { pid: 999_999, startedAt: "" },
    heartbeatAt: o.heartbeatAt ?? createdAt + 30 * 60_000,
    snapshot: (() => {
      const session = new DownloadSession(spec.init, createdAt);
      if (o.seconds !== undefined) session.ytdlp({ type: "recording", seconds: o.seconds }, createdAt + 1000);
      return session.getSnapshot();
    })(),
    savedCount: 0,
    children: [],
    cleanup: EMPTY_CLEANUP,
    live: { phase: o.phase ?? "recording", leftovers: o.leftovers },
  } satisfies JobState);
  return dir;
}

const resultOf = (dir: string) => readJob(dir)!.result!;
const valueOf = (result: JobResult) => {
  if (!result.outcome.ok) throw new Error(`job failed: ${JSON.stringify(result.outcome.error)}`);
  return result.outcome.value as VideoDownloadResult;
};

describe("requestStop", () => {
  it("writes the mode whole, with no temporary file left", () => {
    const dir = createJobDir(env.jobsRoot, "stop-run");
    requestStop(dir, "finish");
    expect(fs.readFileSync(path.join(dir, "stop"), "utf8")).toBe("finish");
    expect(fs.readdirSync(dir)).toEqual(["stop"]);
    requestStop(dir);
    expect(fs.readFileSync(path.join(dir, "stop"), "utf8")).toBe("cancel");
  });
  it("never turns a cancel into a finish", () => {
    const dir = createJobDir(env.jobsRoot, "stop-run");
    requestStop(dir, "cancel");
    requestStop(dir, "finish");
    expect(fs.readFileSync(path.join(dir, "stop"), "utf8")).toBe("cancel");
  });
});

d("stopping a recording", () => {
  it("saves it on runBackgroundJob's finish signal, and shows it recording first", async () => {
    const file = fromNow();
    const finish = new AbortController();
    const phases: string[] = [];
    const { result } = await runVideoJob(env, liveJob(), {
      finishSignal: finish.signal,
      onSnapshot: (s) => {
        if (s.live && phases.at(-1) !== s.live.phase) phases.push(s.live.phase);
        if (s.live?.phase === "recording" && (s.live.seconds ?? 0) > 0) finish.abort();
      },
    });
    expect(result.live?.endedBy).toBe("finish");
    expect(result.filePath).toBe(file);
    expect(formatOf(file)).toContain("mp4");
    expect(phases[0]).toBe("recording");
  }, 30000);

  it("discards it when a cancel follows a finish", async () => {
    fromNow();
    const finish = new AbortController();
    const cancel = new AbortController();
    const done = runVideoJob(env, liveJob(), {
      finishSignal: finish.signal,
      stopSignal: cancel.signal,
      onSnapshot: (s) => {
        if (s.live?.phase === "recording" && (s.live.seconds ?? 0) > 0 && !finish.signal.aborted) {
          finish.abort();
          cancel.abort();
        }
      },
    });
    await expect(done).rejects.toMatchObject({ name: "AbortError" });
    await waitFor(() => fs.readdirSync(out).length === 0, 5000);
  }, 30000);

  it("saves it on a finish and never signals the worker", async () => {
    const file = fromNow();
    const { dir } = await startJob(env, liveJob());
    await waitFor(() => recording(readJob(dir)?.state));
    const result = await stopJob(dir, { mode: "finish", graceMs: 1 });
    const value = valueOf(result);
    expect(value.live?.endedBy).toBe("finish");
    expect(value.filePath).toBe(file);
    expect(formatOf(file)).toContain("mp4");
  }, 30000);

  it.skipIf(process.platform === "win32")(
    "waits for a worker that does not answer a finish instead of ending it",
    async () => {
      const file = fromNow();
      const { dir } = await startJob(env, liveJob());
      const state = await waitFor(() => {
        const s = readJob(dir)?.state;
        return recording(s) ? s : undefined;
      });
      // Frozen, as a worker busy with a long finish may look: the heartbeat goes stale but the process is proven.
      process.kill(state!.worker.pid, "SIGSTOP");
      let settled = false;
      const stopping = stopJob(dir, { mode: "finish", graceMs: 500 }).finally(() => (settled = true));
      await new Promise((resolve) => setTimeout(resolve, 12_000));
      expect(settled).toBe(false);
      expect(await isSameProcess(state!.worker)).toBe("same");
      process.kill(state!.worker.pid, "SIGCONT");
      const value = valueOf(await stopping);
      expect(value.filePath).toBe(file);
      expect(formatOf(file)).toContain("mp4");
    },
    40000,
  );

  it.skipIf(process.platform === "win32")(
    "discards it when a cancel has to end the worker",
    async () => {
      fromNow();
      const { dir } = await startJob(env, liveJob());
      const state = await waitFor(() => {
        const s = readJob(dir)?.state;
        return recording(s) ? s : undefined;
      });
      process.kill(state!.worker.pid, "SIGSTOP"); // cannot see the stop file
      const result = await stopJob(dir, { mode: "cancel", graceMs: 1000 });
      expect(result.outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
      await waitFor(() => fs.readdirSync(out).length === 0, 5000);
    },
    40000,
  );
});

d("settling a recording whose worker died", () => {
  it("finishes it in a worker of its own and settles it as saved", async () => {
    const part = ts(path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4.part"));
    // A finish that died part way left its temporary file: junk, never the recording.
    const junk = path.join(out, "ISS (abc) 2026-12-20 05.02.07.finishing-0a1b2c3d.mp4");
    fs.writeFileSync(junk, "half");
    const dir = deadRecording({ leftovers: [part, part.slice(0, -".part".length)] });

    const started = Date.now();
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    // The settle step only starts the finish; it does not wait for it.
    expect(Date.now() - started).toBeLessThan(5000);
    // No cancel for the worker to find: a stop file saying so would discard the recording.
    expect(fs.existsSync(path.join(dir, "stop"))).toBe(false);

    const result = await watchJob(dir, { pollMs: 100 });
    const value = valueOf(result);
    expect(value.live?.endedBy).toBe("interrupted");
    const final = path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4");
    expect(value.filePath).toBe(final);
    expect(formatOf(final)).toContain("mp4");
    expect(fs.readdirSync(out)).toEqual([path.basename(final)]);
    expect(result.savedCount).toBe(1);
  }, 30000);

  it("names the length the dead worker recorded", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part], seconds: 3723 });
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    const result = await watchJob(dir, { pollMs: 100 });
    expect(valueOf(result).live).toMatchObject({ endedBy: "interrupted", seconds: 3723 });
    expect(describeJobOutcome(readJob(dir)!.spec, result).message).toBe(
      "ISS (abc).mp4 · 1:02:03 · The recording was interrupted; what was recorded is saved.",
    );
  }, 30000);

  it("reads as finishing while it is converted", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part], seconds: 12 });
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    expect(jobSnapshot(readJob(dir)!)).toMatchObject({ stage: "process", live: { phase: "finishing", seconds: 12 } });
    await watchJob(dir, { pollMs: 100 });
  }, 30000);

  it("lets only one command start the finish", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part] });
    const [a, b] = await Promise.all([reconcileDeadJob(readJob(dir)!), reconcileDeadJob(readJob(dir)!)]);
    expect(a).toBeUndefined();
    expect(b).toBeUndefined();
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    expect(fs.readdirSync(dir).filter((f) => f.startsWith("recovering"))).toEqual(["recovering.1"]);
    const value = valueOf(await watchJob(dir, { pollMs: 100 }));
    expect(fs.readdirSync(out)).toEqual([path.basename(value.filePath)]);
  }, 30000);

  it("keeps the files and names them when the recording can't be finished", async () => {
    const part = path.join(out, "ISS (abc).mp4.part");
    fs.writeFileSync(part, "not a stream");
    const dir = deadRecording({ leftovers: [part] });
    expect(await reconcileDeadJob(readJob(dir)!)).toBeUndefined();
    const result = await watchJob(dir, { pollMs: 100 });
    expect(result.outcome.ok).toBe(false);
    if (result.outcome.ok) return;
    expect(result.outcome.error.name).toBe("InterruptedError");
    expect(result.outcome.error.kept).toEqual([part]);
    expect(result.outcome.error.message).toContain("ISS (abc).mp4.part");
    expect(fs.readFileSync(part, "utf8")).toBe("not a stream");
  }, 30000);

  it("settles a job that died while waiting as an ordinary interrupted one", async () => {
    const dir = deadRecording({ leftovers: [], phase: "waiting" });
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toEqual({ ok: false, error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE } });
  });

  it("discards the recording when the person asked for a cancel before the worker died", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part] });
    requestStop(dir, "cancel");
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.readdirSync(out)).toEqual([]);
  });

  it("keeps the files without a finish when finishing was tried too often", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part] });
    // Three finishes that each died long ago.
    for (const attempt of [1, 2, 3]) {
      const marker = path.join(dir, `recovering.${attempt}`);
      writeJsonAtomic(marker, { schema: 1 });
      const old = new Date(Date.now() - 60 * 60_000);
      fs.utimesSync(marker, old, old);
    }
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError", kept: [part] } });
    expect(fs.existsSync(part)).toBe(true);
  });

  it("keeps the files when there is no worker to finish them with", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part], worker: false });
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError", kept: [part] } });
    expect(fs.existsSync(part)).toBe(true);
  });

  it("does not hold up the settle step, and records the saved recording once it is finished", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    deadRecording({ leftovers: [part] });
    const started = Date.now();
    expect(await settleFinishedJobs(env)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(5000);
    let entries: Awaited<ReturnType<typeof settleFinishedJobs>> = [];
    const deadline = Date.now() + 20_000;
    while (entries.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      entries = await settleFinishedJobs(env);
    }
    expect(entries).toHaveLength(1);
    expect(entries[0].outcome).toMatchObject({ status: "done", title: "Recording Saved" });
    expect(entries[0].outcome.message).toContain("The recording was interrupted; what was recorded is saved.");
    expect((await loadHistory())[0]).toMatchObject({ status: "done", filePath: path.join(out, "ISS (abc).mp4") });
  }, 30000);

  it("removes a dead finish's temporary file on a discard", async () => {
    const part = ts(path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4.part"));
    fs.writeFileSync(path.join(out, "ISS (abc) 2026-12-20 05.02.07.finishing-0a1b2c3d.mp4"), "half");
    const dir = deadRecording({ leftovers: [part] });
    requestStop(dir, "cancel");
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(fs.readdirSync(out)).toEqual([]);
  });

  it("leaves no temporary file beside the files it keeps after the last attempt", async () => {
    const part = ts(path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4.part"));
    fs.writeFileSync(path.join(out, "ISS (abc) 2026-12-20 05.02.07.finishing-0a1b2c3d.mp4"), "half");
    const dir = deadRecording({ leftovers: [part] });
    for (const attempt of [1, 2, 3]) {
      const marker = path.join(dir, `recovering.${attempt}`);
      writeJsonAtomic(marker, { schema: 1 });
      const old = new Date(Date.now() - 60 * 60_000);
      fs.utimesSync(marker, old, old);
    }
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError", kept: [part] } });
    expect(fs.readdirSync(out)).toEqual([path.basename(part)]);
  });

  it("says the finish could not be started when its worker is gone, without burning attempts", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part] });
    const jobFile = path.join(dir, "job.json");
    const spec = readJson<VideoJobSpec>(jobFile)!;
    writeJsonAtomic(jobFile, { ...spec, live: { ...spec.live!, worker: { path: path.join(out, "gone.cjs") } } });
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({
      ok: false,
      error: { name: "InterruptedError", kept: [part] },
    });
    if (result?.outcome.ok !== false) return;
    expect(result.outcome.error.message).toContain("could not be started");
    expect(fs.readdirSync(dir).filter((f) => f.startsWith("recovering"))).toEqual([]);
    expect(fs.existsSync(part)).toBe(true);
  });

  it("says the finish could not be started when its worker can't be spawned", async () => {
    const part = ts(path.join(out, "ISS (abc).mp4.part"));
    const dir = deadRecording({ leftovers: [part] });
    const jobFile = path.join(dir, "job.json");
    const spec = readJson<VideoJobSpec>(jobFile)!;
    writeJsonAtomic(jobFile, {
      ...spec,
      live: { ...spec.live!, worker: { path: workerPath, execPath: path.join(out, "no-such-runtime") } },
    });
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result?.outcome).toMatchObject({
      ok: false,
      error: { name: "InterruptedError", kept: [part] },
    });
    if (result?.outcome.ok !== false) return;
    expect(result.outcome.error.message).toContain("could not be started");
    expect(fs.readdirSync(dir).filter((f) => f.startsWith("recovering"))).toEqual(["recovering.1"]);
    expect(fs.existsSync(part)).toBe(true);
  });

  it("lets a recovery worker go untouched when a later attempt was started", async () => {
    const part = path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4.part");
    fs.writeFileSync(part, "recorded");
    const temp = path.join(out, "ISS (abc) 2026-12-20 05.02.07.finishing-0a1b2c3d.mp4");
    fs.writeFileSync(temp, "the later attempt's");
    const dir = deadRecording({ leftovers: [part] });
    writeJsonAtomic(path.join(dir, "recovering.1"), { schema: 1 });
    writeJsonAtomic(path.join(dir, "recovering.2"), { schema: 1 });
    const stateBefore = fs.readFileSync(path.join(dir, "state.json"), "utf8");
    // Attempt 1, booting late: attempt 2 is the finish now.
    await runJob(dir, { recovery: 1 });
    expect(fs.readFileSync(path.join(dir, "state.json"), "utf8")).toBe(stateBefore);
    expect(fs.existsSync(path.join(dir, "result.json"))).toBe(false);
    expect(fs.readFileSync(temp, "utf8")).toBe("the later attempt's");
    expect(fs.readFileSync(part, "utf8")).toBe("recorded");
  });

  it("finishes the recording as the newest attempt", async () => {
    const part = ts(path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4.part"));
    const dir = deadRecording({ leftovers: [part] });
    writeJsonAtomic(path.join(dir, "recovering.1"), { schema: 1 });
    writeJsonAtomic(path.join(dir, "recovering.2"), { schema: 1 });
    await runJob(dir, { recovery: 2 });
    const value = valueOf(resultOf(dir));
    expect(value.filePath).toBe(path.join(out, "ISS (abc) 2026-12-20 05.02.07.mp4"));
  }, 20000);

  it("makes a worker that was in fact alive let go of the recording", async () => {
    const file = fromNow();
    const { dir } = await startJob(env, liveJob());
    await waitFor(() => recording(readJob(dir)?.state));
    // As a command that judged the worker dead does before it starts the finish.
    writeJsonAtomic(path.join(dir, "recovering.1"), { schema: 1 });
    // The worker ends its tool and writes no result of its own.
    const state = readJob(dir)!.state!;
    await waitFor(() => {
      try {
        process.kill(state.worker.pid, 0);
        return undefined;
      } catch {
        return true;
      }
    });
    expect(readJob(dir)!.result).toBeUndefined();
    expect(fs.existsSync(`${file}.part`)).toBe(true);
  }, 30000);
});

describe("runningRecordings", () => {
  function running(runId: string, o: { live?: JobState["live"]; recording?: boolean; heartbeatAt?: number }) {
    const dir = createJobDir(env.jobsRoot, runId);
    const job = liveJob();
    const spec = {
      ...job,
      ...(o.recording === false ? { options: { ...job.options, live: undefined }, live: undefined } : {}),
      schema: 1,
      runId,
      key: `key-${runId}`,
      createdAt: Date.now() - 60_000,
    };
    writeJsonAtomic(path.join(dir, "job.json"), spec);
    writeJsonAtomic(path.join(dir, "state.json"), {
      schema: 1,
      runId,
      worker: { pid: process.pid, startedAt: "" },
      heartbeatAt: o.heartbeatAt ?? Date.now(),
      snapshot: new DownloadSession(spec.init, spec.createdAt).getSnapshot(),
      savedCount: 0,
      children: [],
      cleanup: EMPTY_CLEANUP,
      ...(o.live ? { live: o.live } : {}),
    });
  }
  it("lists the recordings and waits that run, not finishes, downloads or dead ones", async () => {
    running("a-recording", { live: { phase: "recording", leftovers: [] } });
    running("b-waiting", { live: { phase: "waiting", leftovers: [] } });
    running("c-finishing", { live: { phase: "finishing", leftovers: [] } });
    running("d-download", { recording: false });
    running("e-dead", { live: { phase: "recording", leftovers: [] }, heartbeatAt: 0 });
    // A job whose worker has not written its state yet is starting, and counts.
    const starting = createJobDir(env.jobsRoot, "f-starting");
    writeJsonAtomic(path.join(starting, "job.json"), {
      ...liveJob(),
      schema: 1,
      runId: "f-starting",
      key: "key-f",
      createdAt: Date.now(),
    });
    // e-dead's worker is this process, which is alive: give it a pid that is gone.
    const dead = path.join(env.jobsRoot, "e-dead", "state.json");
    writeJsonAtomic(dead, { ...readJson<JobState>(dead)!, worker: { pid: 999_999, startedAt: "" } });
    const ids = (await runningRecordings(env)).map((job) => job.spec.runId).sort();
    expect(ids).toEqual(["a-recording", "b-waiting", "f-starting"]);
  });
});

d("the worker's own result for a recording", () => {
  it("is not written once a command has taken the recording over", async () => {
    const dir = createJobDir(env.jobsRoot, "taken");
    const file = fromNow();
    writeJsonAtomic(path.join(dir, "job.json"), { ...liveJob(), schema: 1, runId: "taken", key: "k", createdAt: 1 });
    const take = (async () => {
      await waitFor(() => recording(readJson<JobState>(path.join(dir, "state.json"))));
      writeJsonAtomic(path.join(dir, "recovering.1"), { schema: 1 });
    })();
    await runJob(dir);
    await take;
    expect(fs.existsSync(path.join(dir, "result.json"))).toBe(false);
    expect(fs.existsSync(`${file}.part`)).toBe(true);
  }, 20000);
});

describe("the cooldown", () => {
  it("starts when YouTube blocks a recording that is saved", async () => {
    const part = path.join(out, "x.mp4");
    const dir = createJobDir(env.jobsRoot, "blocked");
    const spec: VideoJobSpec = {
      ...liveJob(),
      schema: 1,
      runId: "blocked",
      key: "k",
      createdAt: Date.now() - 60_000,
      youtube: { session: "guest" },
    };
    writeJsonAtomic(path.join(dir, "job.json"), spec);
    const finishedAt = Date.now() - 1000;
    writeJsonAtomic(path.join(dir, "result.json"), {
      schema: 1,
      runId: "blocked",
      finishedAt,
      savedCount: 1,
      outcome: {
        ok: true,
        value: {
          filePath: part,
          files: [part],
          failure: "frame= 10 size= 512KiB time=00:00:40.03\nERROR: Sign in to confirm you’re not a bot",
          live: { endedBy: "blocked", leftovers: [] },
        },
      },
      snapshot: new DownloadSession(spec.init, spec.createdAt).getSnapshot(),
    } satisfies JobResult);
    const [settled] = await settleFinishedJobs(env);
    expect(settled.outcome).toMatchObject({ status: "done", title: "Recording Saved" });
    expect(settled.outcome.message).toContain("YouTube Rate Limit");
    expect(settled.outcome.message).not.toContain("frame=");
    const raw = await LocalStorage.getItem<string>(RATE_LIMIT_STORAGE_KEY);
    const stored = JSON.parse(raw ?? "{}") as { cooldownUntil?: { guest?: number } };
    expect(stored.cooldownUntil?.guest).toBeGreaterThan(finishedAt);
  });
});
