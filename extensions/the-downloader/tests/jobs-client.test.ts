// tests/jobs-client.test.ts
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWorker } from "../scripts/build-worker.mjs";
import { DownloadSession, DownloadSnapshot } from "../src/lib/download-session";
import { createJobDir, jobKey, listJobDirs, writeJsonAtomic } from "../src/lib/jobs/files";
import { isSameProcess } from "../src/lib/jobs/process";
import { EMPTY_CLEANUP, LiveStreamError } from "../src/lib/ytdlp";
import {
  AlreadyRunningError,
  INTERRUPTED_MESSAGE,
  JobEnv,
  NewJob,
  NewJobOf,
  claimResult,
  jobLiveness,
  listJobs,
  readJob,
  reconcileDeadJob,
  requestStop,
  runBackgroundJob,
  runVideoJob,
  startJob,
  stopJob,
  watchJob,
} from "../src/lib/jobs/client";

const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
const GALLERY = path.resolve("tests/fixtures/fake-gallery-dl.mjs");
const CAPTIONS = path.resolve("tests/fixtures/fake-captions.mjs");
let workerPath = "";
let env: JobEnv;
let out = "";

beforeAll(async () => {
  workerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-client-worker-")), "download-worker.cjs");
  await buildWorker({ outfile: workerPath });
});

beforeEach(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), "jobs-client-out-"));
  env = { jobsRoot: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-client-root-")), "jobs"), workerPath };
});

afterEach(async () => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
  // Nothing a test started may outlive it, also when an assertion failed half way.
  for (const job of listJobs(env.jobsRoot)) {
    if (!job.state) continue;
    for (const ref of [job.state.worker, ...job.state.children]) {
      if ((await isSameProcess(ref)) !== "same") continue;
      try {
        process.kill(ref.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }
  // A worker's command line names its job folder and the fake tool's names the output folder, which catches a process
  // that had not been recorded yet.
  if (process.platform !== "win32") {
    for (const folder of [env.jobsRoot, out]) spawnSync("pkill", ["-KILL", "-f", folder]);
  }
});

function newJob(folder: string, patch: Partial<NewJob> = {}): NewJob {
  return {
    kind: "video",
    init: { kind: "video", url: "https://e.com/v", folder, title: "Clip", format: "1080p · MP4" },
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
    // A test must not post real system notifications.
    notify: false,
    ...patch,
  };
}

function galleryNewJob(folder: string): NewJobOf<"gallery"> {
  return {
    kind: "gallery",
    init: { kind: "gallery", url: "https://e.com/g", folder },
    binaryPath: GALLERY,
    options: { url: "https://e.com/g", destination: folder },
    titles: { done: "Downloaded", failed: "Download Failed" },
    loginHint: "Set Cookies from Browser in preferences to use your browser's session.",
    notify: false,
  };
}

function transcriptNewJob(folder: string): NewJobOf<"transcript"> {
  return {
    kind: "transcript",
    init: { kind: "transcript", url: "https://e.com/v", folder },
    url: "https://e.com/v",
    folder,
    // The video lists no captions and the fake saves only English ones, so none are found in German.
    language: "de",
    tools: {
      ytdlPath: CAPTIONS,
      // Only checked for existence: the fake never calls it.
      ffmpegPath: CAPTIONS,
      denoPath: path.join(os.tmpdir(), "no-such-deno"),
      forceIpv4: false,
      idleMs: 10_000,
    },
    notify: false,
  };
}

async function waitFor<T>(fn: () => T | undefined | null | false, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("jobs client", () => {
  it("runs a job to its result in a separate process", async () => {
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    const snapshots: DownloadSnapshot[] = [];
    const { result, savedCount, dir } = await runVideoJob(env, newJob(out), { onSnapshot: (s) => snapshots.push(s) });
    expect(result.filePath).toBe(path.join(out, "Clip (a).mp4"));
    expect(savedCount).toBe(1);
    expect(readJob(dir)!.claimed).toBe(true);
    expect(readJob(dir)!.state!.worker.pid).not.toBe(process.pid);
    expect(snapshots.length).toBeGreaterThan(0);
  });
  it("refuses a second start of the same download", async () => {
    process.env.FAKE_HANG_MS = "30000";
    const first = await startJob(env, newJob(out));
    await waitFor(() => readJob(first.dir)?.state);
    await expect(startJob(env, newJob(out))).rejects.toMatchObject({ runId: first.runId });
    requestStop(first.dir);
    await watchJob(first.dir, {});
  }, 20000);
  it("starts exactly one of two simultaneous starts", async () => {
    process.env.FAKE_HANG_MS = "30000";
    const settled = await Promise.allSettled([startJob(env, newJob(out)), startJob(env, newJob(out))]);
    const won = settled.filter((s) => s.status === "fulfilled");
    const lost = settled.filter((s) => s.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    const winner = (won[0] as PromiseFulfilledResult<{ runId: string; dir: string }>).value;
    const reason = (lost[0] as PromiseRejectedResult).reason;
    expect(reason).toBeInstanceOf(AlreadyRunningError);
    expect(reason).toMatchObject({ runId: winner.runId, dir: winner.dir });
    // The loser took its folder away and never started a worker.
    expect(listJobDirs(env.jobsRoot)).toEqual([winner.dir]);
    await waitFor(() => readJob(winner.dir)?.state);
    if (process.platform !== "win32") {
      const workers = spawnSync("pgrep", ["-f", env.jobsRoot], { encoding: "utf8" }).stdout.trim().split("\n");
      expect(workers.filter(Boolean)).toHaveLength(1);
    }
    requestStop(winner.dir);
    await watchJob(winner.dir, {});
  }, 20000);
  it("starts a different format of the same link", async () => {
    process.env.FAKE_HANG_MS = "30000";
    const first = await startJob(env, newJob(out));
    const second = await startJob(
      env,
      newJob(out, { init: { kind: "video", url: "https://e.com/v", folder: out, format: "720p · MP4" } }),
    );
    expect(second.runId).not.toBe(first.runId);
    for (const j of [first, second]) {
      requestStop(j.dir);
      await watchJob(j.dir, {});
    }
  }, 20000);
  it("rejects with AbortError when stopped, carrying what was saved", async () => {
    process.env.FAKE_HANG_MS = "30000";
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 1500);
    await expect(runVideoJob(env, newJob(out), { stopSignal: stop.signal })).rejects.toMatchObject({
      name: "AbortError",
      savedCount: 0,
    });
  }, 20000);
  it("rejects at once without a job when already stopped", async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(runVideoJob(env, newJob(out), { stopSignal: stop.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(listJobDirs(env.jobsRoot)).toEqual([]);
  });
  it("rebuilds a live-stream refusal as LiveStreamError", async () => {
    process.env.FAKE_STDOUT = "[download] https://e.com/v does not pass filter (!is_live), skipping ..";
    await expect(runVideoJob(env, newJob(out), {})).rejects.toBeInstanceOf(LiveStreamError);
  });
  it("still reads a sleeping worker as running", async () => {
    process.env.FAKE_HANG_MS = "30000";
    const { dir } = await startJob(env, newJob(out));
    await waitFor(() => readJob(dir)?.state);
    expect(await jobLiveness(readJob(dir)!, Date.now() + 60 * 60_000)).toBe("running"); // heartbeat an hour stale, process alive
    requestStop(dir);
    await watchJob(dir, {});
  }, 20000);
  it("settles a killed worker as interrupted and stops what it started", async () => {
    const stream = path.join(out, "Clip (a).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "60000";
    const { dir } = await startJob(env, newJob(out));
    const state = await waitFor(() => {
      const s = readJob(dir)?.state;
      return s && s.children.length > 0 && s.cleanup.destinations.length > 0 ? s : undefined;
    });
    process.kill(state.worker.pid, "SIGKILL");
    const result = await watchJob(dir, { pollMs: 200 });
    expect(result.outcome).toEqual({ ok: false, error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE } });
    expect(fs.existsSync(`${stream}.part`)).toBe(false);
    await waitFor(() => {
      try {
        process.kill(state.children[0].pid, 0);
        return undefined;
      } catch {
        return true;
      }
    });
  }, 30000);
  it("settles a dead job of the same download before starting it again", async () => {
    const stream = path.join(out, "Clip (a).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "60000";
    const old = await startJob(env, newJob(out));
    const state = await waitFor(() => {
      const s = readJob(old.dir)?.state;
      return s && s.children.length > 0 && s.cleanup.destinations.length > 0 ? s : undefined;
    });
    process.kill(state.worker.pid, "SIGKILL"); // its tool keeps running
    const deadline = Date.now() + 20_000;
    while ((await jobLiveness(readJob(old.dir)!)) !== "dead") {
      if (Date.now() > deadline) throw new Error("the old job never read as dead");
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const fresh = await startJob(env, newJob(out));
    // The new worker has not recorded a tool yet, and the old one is already gone and settled.
    expect(readJob(fresh.dir)?.state?.children ?? []).toEqual([]);
    expect(() => process.kill(state.children[0].pid, 0)).toThrow();
    expect(readJob(old.dir)!.result!.outcome).toEqual({
      ok: false,
      error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE },
    });
    requestStop(fresh.dir);
    await watchJob(fresh.dir, {});
  }, 40000);
  it("leaves a stop file when it settles a dead job", async () => {
    const job = newJob(out);
    const runId = "dead-run";
    const dir = createJobDir(env.jobsRoot, runId);
    const createdAt = Date.now() - 60_000; // never wrote a state: its worker did not come up
    writeJsonAtomic(path.join(dir, "job.json"), {
      ...job,
      schema: 1,
      runId,
      key: jobKey({ kind: "video", url: job.init.url, folder: out, format: job.init.format }),
      createdAt,
    });
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result).toMatchObject({ finishedAt: createdAt, savedCount: 0 });
    expect(result.outcome).toEqual({ ok: false, error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE } });
    expect(fs.readFileSync(path.join(dir, "stop"), "utf8")).toBe("cancel");
  });
  it("treats a job of an unknown kind as absent", () => {
    const job = newJob(out);
    const write = (runId: string, kind: string) =>
      writeJsonAtomic(path.join(createJobDir(env.jobsRoot, runId), "job.json"), {
        ...job,
        kind,
        schema: 1,
        runId,
        key: jobKey({ kind: "video", url: job.init.url, folder: out, format: job.init.format }),
        createdAt: Date.now(),
      });
    write("torrent-run", "torrent");
    write("video-run", "video");
    expect(readJob(path.join(env.jobsRoot, "torrent-run"))).toBeUndefined();
    expect(listJobs(env.jobsRoot).map((j) => j.spec.runId)).toEqual(["video-run"]);
  });
  it.skipIf(process.platform === "win32")(
    "ends a worker that does not answer the stop file",
    async () => {
      process.env.FAKE_HANG_MS = "60000";
      const { dir } = await startJob(env, newJob(out));
      const state = await waitFor(() => readJob(dir)?.state);
      process.kill(state.worker.pid, "SIGSTOP"); // frozen: it cannot see the stop file
      const result = await stopJob(dir, { graceMs: 1000 });
      expect(result.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError" } });
      await waitFor(() => {
        try {
          process.kill(state.worker.pid, 0);
          return undefined;
        } catch {
          return true;
        }
      });
    },
    30000,
  );
  it("marks a viewer apart from the owner", async () => {
    process.env.FAKE_HANG_MS = "30000";
    const { dir } = await startJob(env, newJob(out));
    const leave = new AbortController();
    const viewing = watchJob(dir, { viewer: true, signal: leave.signal });
    await waitFor(() => fs.existsSync(path.join(dir, "viewing")));
    expect(fs.existsSync(path.join(dir, "watching"))).toBe(false);
    leave.abort();
    await expect(viewing).rejects.toMatchObject({ name: "AbortError" });
    requestStop(dir);
    await watchJob(dir, {});
  }, 20000);
  it("gives the result to one claimer only", async () => {
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    const { dir } = await startJob(env, newJob(out));
    await watchJob(dir, {});
    expect(claimResult(dir)).toBeDefined();
    expect(claimResult(dir)).toBeUndefined();
  });

  it("resolves with a gallery job's value", async () => {
    process.env.FAKE_FILES = "3";
    const { value, savedCount } = await runBackgroundJob(env, galleryNewJob(out), {});
    expect(value).toEqual({ files: 3 });
    expect(savedCount).toBe(3);
  });
  it("rejects with the files a failed gallery saved", async () => {
    process.env.FAKE_FILES = "2";
    process.env.FAKE_STDERR = "ERROR: one item failed";
    process.env.FAKE_EXIT = "1";
    await expect(runBackgroundJob(env, galleryNewJob(out), {})).rejects.toMatchObject({
      name: "GalleryDownloadError",
      files: 2,
      savedCount: 2,
    });
  });
  it("rejects with the reason a transcript is missing", async () => {
    process.env.FAKE_INFO = '{"id":"abc","title":"Talk"}';
    await expect(runBackgroundJob(env, transcriptNewJob(out), {})).rejects.toMatchObject({
      name: "NoTranscriptError",
      reason: "none",
    });
  });
  it("removes exactly the files a dead webpage job listed", async () => {
    const reserved = path.join(out, "Page.html");
    const kept = path.join(out, "Page (1).html");
    fs.writeFileSync(reserved, "half a page");
    fs.writeFileSync(kept, "a page saved before");
    const runId = "dead-webpage";
    const dir = createJobDir(env.jobsRoot, runId);
    const createdAt = Date.now() - 60_000;
    const init = { kind: "website" as const, url: "https://e.com/page", folder: out };
    writeJsonAtomic(path.join(dir, "job.json"), {
      kind: "website",
      init,
      url: init.url,
      folder: out,
      save: { mode: "html", binaryPath: "/bin/false", noJavaScript: false, idleMs: 10_000 },
      titles: { done: "Webpage Saved", failed: "Save Failed" },
      notify: false,
      schema: 1,
      runId,
      key: jobKey({ kind: "website", url: init.url, folder: out }),
      createdAt,
    });
    writeJsonAtomic(path.join(dir, "state.json"), {
      schema: 1,
      runId,
      // A worker that is gone: no such process, and a heartbeat long stale.
      worker: { pid: 999_999, startedAt: "" },
      heartbeatAt: createdAt,
      snapshot: new DownloadSession(init, createdAt).getSnapshot(),
      savedCount: 0,
      children: [],
      cleanup: { ...EMPTY_CLEANUP, extras: [reserved] },
    });
    const result = await reconcileDeadJob(readJob(dir)!);
    expect(result.outcome).toMatchObject({ ok: false, error: { name: "InterruptedError" } });
    expect(fs.existsSync(reserved)).toBe(false);
    expect(fs.existsSync(kept)).toBe(true);
  });
  it("still returns a video job's result under `result`", async () => {
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    const { result, savedCount, runId, dir } = await runVideoJob(env, newJob(out), {});
    expect(result).toMatchObject({ filePath: path.join(out, "Clip (a).mp4") });
    expect(savedCount).toBe(1);
    expect(readJob(dir)!.spec.runId).toBe(runId);
  });
});
