// tests/queue.test.ts
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWorker } from "../scripts/build-worker.mjs";
import { DownloadSnapshot } from "../src/lib/download-session";
import {
  JOB_FILE,
  JobSpec,
  PAUSED_FILE,
  QUEUED_FILE,
  QUEUE_FILE,
  STARTED_FILE,
  STATE_FILE,
  createJobDir,
  jobKey,
  readJson,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { isSameProcess } from "../src/lib/jobs/process";
import {
  AlreadyRunningError,
  JobEnv,
  NewJob,
  jobLiveness,
  listJobs,
  pumpQueue,
  queueOverlay,
  readJob,
  startJob,
  startQueuedNow,
  watchJob,
} from "../src/lib/jobs/client";
import { settleFinishedJobs } from "../src/lib/jobs/settle";
import { siteOf } from "../src/lib/site";
import { DOWNLOADS_AT_ONCE } from "../src/lib/limit-constants";

// The real worker, built once, runs a stand-in tool that waits for a `go` file in its own output folder, so a test
// decides when each download ends. A pump test that needs no download names a fake worker that only logs its start.

let workerPath = "";
let tool = "";
let fakeWorker = "";
let base = "";
let env: JobEnv;
let log = "";

beforeAll(async () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "queue-bin-"));
  workerPath = path.join(bin, "download-worker.cjs");
  await buildWorker({ outfile: workerPath });
  tool = path.join(bin, "gate-tool.mjs");
  fs.writeFileSync(
    tool,
    `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const folder = path.dirname(args[args.indexOf("-o") + 1]);
const name = path.basename(folder);
const log = path.join(path.dirname(folder), "log.txt");
fs.appendFileSync(log, "start " + name + "\\n");
while (!fs.existsSync(path.join(folder, "go"))) await new Promise((r) => setTimeout(r, 50));
fs.appendFileSync(log, "end " + name + "\\n");
const file = path.join(folder, name + ".mp4");
fs.writeFileSync(file, "x");
console.log("THE-DOWNLOADER-FILEPATH:" + file);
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
fs.appendFileSync(path.join(path.dirname(path.dirname(dir)), "log.txt"), "start " + path.basename(dir) + "\\n");
setTimeout(() => undefined, 60_000);
`,
  );
});

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "queue-"));
  log = path.join(base, "log.txt");
  env = { jobsRoot: path.join(base, "jobs"), workerPath };
  fs.mkdirSync(env.jobsRoot, { recursive: true });
});

afterEach(async () => {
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
  // Every worker's command line names its job folder, and every tool's names its output folder: both are under base.
  if (process.platform !== "win32") spawnSync("pkill", ["-KILL", "-f", base]);
});

async function waitFor<T>(fn: () => T | undefined | null | false, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const logLines = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : []);
const has = (dir: string, file: string) => fs.existsSync(path.join(dir, file));

/** A video download into `<base>/<name>`, run by the gate tool. */
function gated(name: string, patch: Partial<NewJob> = {}): NewJob {
  const folder = path.join(base, name);
  fs.mkdirSync(folder, { recursive: true });
  const url = `https://e.com/${name}`;
  return {
    kind: "video",
    init: { kind: "video", url, folder, title: name, format: "1080p · MP4" },
    binaryPath: tool,
    options: { url, format: "best#mp4", outputTemplate: path.join(folder, "%(title)s.%(ext)s"), ffmpegPath: "ffmpeg" },
    list: false,
    noun: "video",
    verb: "Download",
    notify: false,
    ...patch,
  } as NewJob;
}
const release = (name: string) => fs.writeFileSync(path.join(base, name, "go"), "");

/** A job folder made by hand, waiting (`queued`) unless told otherwise, whose worker is the fake one. */
function handMade(
  name: string,
  o: {
    createdAt?: number;
    batch?: JobSpec["batch"];
    url?: string;
    markers?: ("queued" | "started" | "paused")[];
    live?: boolean;
  } = {},
): string {
  const dir = createJobDir(env.jobsRoot, name);
  const url = o.url ?? `https://e.com/${name}`;
  const folder = path.join(base, "out");
  const spec = {
    kind: "video",
    init: { kind: "video", url, folder, title: name },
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
    notify: false,
    worker: { path: fakeWorker },
    ...(o.batch ? { batch: o.batch } : {}),
    schema: 1,
    runId: name,
    key: jobKey({ kind: "video", url, folder }),
    createdAt: o.createdAt ?? Date.now(),
  } as JobSpec;
  writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  const at = Date.now();
  for (const marker of o.markers ?? ["queued"]) {
    const value = marker === "paused" ? { schema: 1, at, reason: "user" } : { schema: 1, at };
    writeJsonAtomic(path.join(dir, marker), value);
  }
  return dir;
}

describe("site", () => {
  it("names a link's site", () => {
    expect(siteOf("https://www.YouTube.com/watch?v=a")).toBe("youtube.com");
    expect(siteOf("https://m.youtube.com/watch?v=a")).toBe("youtube.com");
    expect(siteOf("https://youtu.be/a")).toBe("youtube.com");
    expect(siteOf("https://music.youtube.com/watch?v=a")).toBe("youtube.com");
    expect(siteOf("https://www.youtube-nocookie.com/embed/a")).toBe("youtube.com");
    expect(siteOf("https://mobile.twitter.com/x")).toBe("twitter.com");
    expect(siteOf("https://vimeo.com/1")).toBe("vimeo.com");
    // A site's other hosts are the same site: a block on one holds the links to the others.
    expect(siteOf("https://player.vimeo.com/1")).toBe("vimeo.com");
    expect(siteOf("https://www.tiktok.com/@a/video/1")).toBe("tiktok.com");
    expect(siteOf("https://vm.tiktok.com/ZM1/")).toBe("tiktok.com");
    expect(siteOf("https://a.b.c.example.org./x")).toBe("example.org");
    // Under a country code's usual second level the site is three labels; under any other, two.
    expect(siteOf("https://www.bbc.co.uk/iplayer")).toBe("bbc.co.uk");
    expect(siteOf("https://news.abc.net.au/x")).toBe("abc.net.au");
    expect(siteOf("https://video.example.com.br/x")).toBe("example.com.br");
    expect(siteOf("https://www.example.de/x")).toBe("example.de");
    expect(siteOf("https://sub.example.io/x")).toBe("example.io");
    expect(siteOf("https://co.uk/x")).toBe("co.uk");
    // An address or this machine stays whole, without its port.
    expect(siteOf("http://127.0.0.1:8080/a")).toBe("127.0.0.1");
    expect(siteOf("http://[::1]:9000/a")).toBe("[::1]");
    expect(siteOf("http://localhost:3000/a")).toBe("localhost");
    expect(siteOf("not a link")).toBe("");
  });
  it("caps three downloads by default", () => {
    expect(DOWNLOADS_AT_ONCE).toBe(3);
  });
});

describe("queue", () => {
  it("starts a job with a free slot in the same call", async () => {
    const { dir } = await startJob({ ...env, maxAtOnce: 3 }, gated("a"));
    expect(has(dir, STARTED_FILE)).toBe(true);
    expect(has(dir, QUEUED_FILE)).toBe(false);
    expect(readJob(dir)!.spec.worker).toEqual({ path: workerPath });
    await waitFor(() => logLines().includes("start a"));
    release("a");
    const result = await watchJob(dir, {});
    expect(result.outcome.ok).toBe(true);
  }, 20000);

  it("starts a waiting job when the running one ends, through the worker's own pump", async () => {
    const capped = { ...env, maxAtOnce: 1 };
    const first = await startJob(capped, gated("a"));
    const second = await startJob(capped, gated("b"));
    expect(has(second.dir, STARTED_FILE)).toBe(false);
    expect(await jobLiveness(readJob(second.dir)!)).toBe("queued");
    await waitFor(() => logLines().includes("start a"));
    release("a");
    // Nothing in this process pumps: the first worker starts the second as it leaves.
    await waitFor(() => readJob(second.dir)?.state, 15_000);
    expect(readJob(first.dir)!.result!.outcome.ok).toBe(true);
    release("b");
    expect((await watchJob(second.dir, {})).outcome.ok).toBe(true);
  }, 30000);

  it("runs three jobs one after another in creation order with a cap of 1", async () => {
    const capped = { ...env, maxAtOnce: 1 };
    const jobs = [];
    for (const name of ["a", "b", "c"]) jobs.push(await startJob(capped, gated(name)));
    expect(jobs.map((j) => has(j.dir, STARTED_FILE))).toEqual([true, false, false]);
    for (const name of ["c", "b", "a"]) release(name);
    await waitFor(() => jobs.every((j) => readJob(j.dir)?.result), 30_000);
    expect(logLines()).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
    for (const j of jobs) expect(readJob(j.dir)!.result!.outcome.ok).toBe(true);
  }, 40000);

  it("starts each job once when two pumps run at once", async () => {
    const now = Date.now();
    const dirs = ["j1", "j2", "j3"].map((name, i) => handMade(name, { createdAt: now + i }));
    const [x, y] = await Promise.all([
      pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: 2 }),
      pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: 2 }),
    ]);
    const started = [...x, ...y];
    expect(new Set(started).size).toBe(started.length);
    expect(started.sort()).toEqual([dirs[0], dirs[1]]);
    await waitFor(() => logLines().length >= 2);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(logLines().sort()).toEqual(["start j1", "start j2"]);
    expect(await jobLiveness(readJob(dirs[2])!)).toBe("queued");
  });

  it("lets one batch job per site run at a time, and other sites' beside it", async () => {
    const now = Date.now();
    const batch = (site: string) => ({ id: "B", size: 4, site, oneAtATime: true });
    const a1 = handMade("a1", { createdAt: now, batch: batch("a.com") });
    const a2 = handMade("a2", { createdAt: now + 1, batch: batch("a.com") });
    const b1 = handMade("b1", { createdAt: now + 2, batch: batch("b.com") });
    const b2 = handMade("b2", { createdAt: now + 3, batch: batch("b.com") });
    // Another batch's job for the same site is not held back by batch B.
    const c1 = handMade("c1", { createdAt: now + 4, batch: { id: "C", size: 1, site: "a.com", oneAtATime: true } });
    expect((await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: null })).sort()).toEqual([a1, b1, c1].sort());
    // While a1 and b1 run, the next pump starts nothing more.
    expect(await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: null })).toEqual([]);
    // a1 ends: a2 is next, b2 still waits for b1.
    writeJsonAtomic(path.join(a1, "result.json"), { schema: 1 });
    expect(await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: null })).toEqual([a2]);
    expect(await jobLiveness(readJob(b2)!)).toBe("queued");
  });

  it("takes the batch rule only from jobs that ask for it", async () => {
    const now = Date.now();
    const batch = { id: "B", size: 2, site: "a.com", oneAtATime: false };
    const a1 = handMade("a1", { createdAt: now, batch });
    const a2 = handMade("a2", { createdAt: now + 1, batch });
    expect((await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: null })).sort()).toEqual([a1, a2].sort());
  });

  it("starts a live recording over the cap and gives it no slot", async () => {
    const capped = { ...env, workerPath: fakeWorker, maxAtOnce: 1 };
    const running = handMade("running", { markers: ["started"] });
    const live = await startJob(capped, {
      ...(gated("live") as Extract<NewJob, { kind: "video" }>),
      options: { ...(gated("live") as Extract<NewJob, { kind: "video" }>).options, live: {} },
      live: {
        finish: { ffmpegPath: "ffmpeg", target: { kind: "video", container: "mp4" } },
        minFreeBytes: 0,
      },
    });
    expect(has(live.dir, STARTED_FILE)).toBe(true);
    expect(has(live.dir, QUEUED_FILE)).toBe(false);
    expect(readJob(live.dir)!.spec).toMatchObject({ worker: { path: fakeWorker }, live: { worker: { path: fakeWorker } } });
    await waitFor(() => logLines().includes(`start ${path.basename(live.dir)}`));
    const waiting = handMade("waiting");
    // The ordinary job holds the one slot.
    expect(await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: 1 })).toEqual([]);
    // It ends; the waiting one takes its slot, beside the recording that is still running.
    writeJsonAtomic(path.join(running, "result.json"), { schema: 1 });
    expect(await jobLiveness(readJob(live.dir)!)).toBe("running");
    expect(await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: 1 })).toEqual([waiting]);
  });

  it("never judges a waiting job dead, however old", async () => {
    const dir = handMade("old", { createdAt: Date.now() - 60 * 60_000 });
    expect(await jobLiveness(readJob(dir)!)).toBe("queued");
    expect(await jobLiveness(readJob(dir)!, Date.now() + 24 * 60 * 60_000)).toBe("queued");
    // And a settle leaves it waiting rather than settling it as interrupted.
    await settleFinishedJobs({ ...env, maxAtOnce: 1 }, Date.now());
    expect(readJob(dir)!.result).toBeUndefined();
  });

  it("reads a paused job as paused, before anything else but a result", async () => {
    const dir = handMade("p", { createdAt: Date.now() - 60 * 60_000, markers: ["started", "paused"] });
    expect(await jobLiveness(readJob(dir)!)).toBe("paused");
    expect(await pumpQueue({ jobsRoot: env.jobsRoot })).toEqual([]);
  });

  it("gives a job started a moment ago its start grace from the start, not from its creation", async () => {
    const dir = handMade("s", { createdAt: Date.now() - 60 * 60_000, markers: ["queued", "started"] });
    expect(await jobLiveness(readJob(dir)!)).toBe("running");
    expect(await jobLiveness(readJob(dir)!, Date.now() + 60_000)).toBe("dead");
  });

  it("reads a folder from before the queue as it did", async () => {
    const dir = handMade("legacy", { markers: [] });
    expect(await jobLiveness(readJob(dir)!)).toBe("running");
    const old = handMade("legacy-old", { createdAt: Date.now() - 60_000, markers: [] });
    expect(await jobLiveness(readJob(old)!)).toBe("dead");
  });

  it("keeps the cap in queue.json", async () => {
    const file = path.join(env.jobsRoot, QUEUE_FILE);
    await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: 2 });
    expect(readJson(file)).toEqual({ schema: 1, max: 2 });
    await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: null });
    expect(readJson(file)).toEqual({ schema: 1, max: null });
    await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: 1 });
    // Without a cap of its own a pump uses the file, and leaves it as it is.
    const now = Date.now();
    const dirs = ["q1", "q2"].map((name, i) => handMade(name, { createdAt: now + i }));
    expect(await pumpQueue({ jobsRoot: env.jobsRoot })).toEqual([dirs[0]]);
    expect(readJson(file)).toEqual({ schema: 1, max: 1 });
  });

  it("has no cap without queue.json, or with one it cannot read", async () => {
    const now = Date.now();
    const dirs = ["n1", "n2", "n3", "n4"].map((name, i) => handMade(name, { createdAt: now + i }));
    expect((await pumpQueue({ jobsRoot: env.jobsRoot })).sort()).toEqual(dirs.slice(0, 4).sort());
    fs.writeFileSync(path.join(env.jobsRoot, QUEUE_FILE), "{ not json");
    const more = ["n5", "n6"].map((name, i) => handMade(name, { createdAt: now + 10 + i }));
    expect((await pumpQueue({ jobsRoot: env.jobsRoot })).sort()).toEqual(more.sort());
  });

  it("never throws", async () => {
    expect(await pumpQueue({ jobsRoot: path.join(base, "no", "such", "root") })).toEqual([]);
    const broken = handMade("broken");
    // A job that names no worker: its start fails, the pump goes on and reports nothing started for it.
    const spec = readJson<JobSpec>(path.join(broken, JOB_FILE))!;
    writeJsonAtomic(path.join(broken, JOB_FILE), { ...spec, worker: undefined });
    const next = handMade("next", { createdAt: spec.createdAt + 1 });
    expect(await pumpQueue({ jobsRoot: env.jobsRoot })).toEqual([next]);
    expect(await jobLiveness(readJob(broken)!, Date.now() + 60_000)).toBe("dead");
  });

  it("says whether the same download runs, waits or is paused", async () => {
    const capped = { ...env, maxAtOnce: 1 };
    const first = await startJob(capped, gated("a"));
    await expect(startJob(capped, gated("a"))).rejects.toMatchObject({
      name: "AlreadyRunningError",
      state: "running",
      message: "This download is already running.",
    });
    const waiting = await startJob(capped, gated("b"));
    const error = await startJob(capped, gated("b")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AlreadyRunningError);
    expect(error).toMatchObject({ runId: waiting.runId, state: "queued" });
    // Paused by hand, as Task 2's pause of a waiting job leaves it.
    fs.renameSync(path.join(waiting.dir, QUEUED_FILE), path.join(waiting.dir, PAUSED_FILE));
    await expect(startJob(capped, gated("b"))).rejects.toMatchObject({
      state: "paused",
      message: "This download is paused. Resume it in Download History.",
    });
    release("a");
    await watchJob(first.dir, {});
  }, 30000);

  it("lets the watcher of a waiting job start it after the slot's worker was killed", async () => {
    const capped = { ...env, workerPath: fakeWorker, maxAtOnce: 1 };
    const first = await startJob(capped, gated("a"));
    const second = await startJob(capped, gated("b"));
    expect(await jobLiveness(readJob(second.dir)!)).toBe("queued");
    await waitFor(() => logLines().includes(`start ${path.basename(first.dir)}`));
    // The first job's worker is killed before it wrote anything; its start was long enough ago to read as dead.
    spawnSync("pkill", ["-KILL", "-f", first.dir]);
    writeJsonAtomic(path.join(first.dir, STARTED_FILE), { schema: 1, at: Date.now() - 60_000 });
    const snapshots: DownloadSnapshot[] = [];
    const leave = new AbortController();
    const watching = watchJob(second.dir, { signal: leave.signal, onSnapshot: (s) => snapshots.push(s) });
    await waitFor(() => logLines().includes(`start ${path.basename(second.dir)}`), 8000);
    leave.abort();
    await expect(watching).rejects.toMatchObject({ name: "AbortError" });
    expect(snapshots[0]).toMatchObject({ status: "running", queue: { state: "queued", ahead: 0 } });
    expect(has(second.dir, STARTED_FILE)).toBe(true);
  }, 20000);

  it("starts a waiting job now whatever the cap", async () => {
    const capped = { ...env, workerPath: fakeWorker, maxAtOnce: 1 };
    await startJob(capped, gated("a"));
    const second = await startJob(capped, gated("b"));
    expect(await startQueuedNow(second.dir)).toBe(true);
    expect(has(second.dir, QUEUED_FILE)).toBe(false);
    await waitFor(() => logLines().includes(`start ${path.basename(second.dir)}`));
    // Not waiting any more: a second Start Now does nothing.
    expect(await startQueuedNow(second.dir)).toBe(false);
  });

  it("counts the waiting jobs ahead of one, and says why one is paused", () => {
    const now = Date.now();
    const a = readJob(handMade("a", { createdAt: now }))!;
    const b = readJob(handMade("b", { createdAt: now + 1 }))!;
    const c = readJob(handMade("c", { createdAt: now + 2 }))!;
    const all = [
      { job: a, liveness: "queued" as const },
      { job: b, liveness: "running" as const },
      { job: c, liveness: "queued" as const },
    ];
    expect(queueOverlay(c, "queued", all)).toEqual({ state: "queued", ahead: 1 });
    expect(queueOverlay(a, "queued", all)).toEqual({ state: "queued", ahead: 0 });
    expect(queueOverlay(b, "running", all)).toBeUndefined();
    const held = handMade("held", { markers: [] });
    writeJsonAtomic(path.join(held, PAUSED_FILE), { schema: 1, at: now, reason: "blocked" });
    expect(queueOverlay(readJob(held)!, "paused", all)).toEqual({ state: "paused", reason: "blocked" });
    expect(queueOverlay(readJob(handMade("p", { markers: ["paused"] }))!, "paused", all)).toEqual({ state: "paused" });
  });

  it("leaves a paused job alone when settling", async () => {
    const paused = handMade("paused", { createdAt: Date.now() - 60 * 60_000, markers: ["paused"] });
    await settleFinishedJobs(env, Date.now());
    expect(readJob(paused)!.result).toBeUndefined();
    expect(has(paused, STATE_FILE)).toBe(false);
  });

  it("moves the queue at the end of a settle", async () => {
    const dir = handMade("w");
    await settleFinishedJobs({ ...env, maxAtOnce: 1 }, Date.now());
    expect(has(dir, STARTED_FILE)).toBe(true);
    expect(readJson(path.join(env.jobsRoot, QUEUE_FILE))).toEqual({ schema: 1, max: 1 });
  });
});
