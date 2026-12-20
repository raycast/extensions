// tests/queue-view-jobs.test.ts
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWorker } from "../scripts/build-worker.mjs";
import { DownloadSnapshot } from "../src/lib/download-session";
import { statusLine } from "../src/lib/download-status";
import { isSameProcess } from "../src/lib/jobs/process";
import {
  JobEnv,
  NewJob,
  PausedJobError,
  jobLiveness,
  listJobs,
  pauseJob,
  resumeJob,
  startJob,
  watchJob,
} from "../src/lib/jobs/client";
import { listJobsForView } from "../src/lib/jobs/queue-view";

// What the views list and show for real job folders as a job waits, is paused and is resumed: the real worker runs a
// stand-in tool that waits for a `go` file, so the test decides when each download ends.

let workerPath = "";
let tool = "";
let base = "";
let env: JobEnv;

beforeAll(async () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "queue-view-bin-"));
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
console.log("[download]  40.0% of 1.00MiB at 1.00MiB/s ETA 00:01");
while (!fs.existsSync(path.join(folder, "go"))) await new Promise((r) => setTimeout(r, 50));
const file = path.join(folder, name + ".mp4");
fs.writeFileSync(file, "x");
console.log("THE-DOWNLOADER-FILEPATH:" + file);
process.exit(0);
`,
    { mode: 0o755 },
  );
});

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "queue-view-"));
  env = { jobsRoot: path.join(base, "jobs"), workerPath, maxAtOnce: 1 };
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
  if (process.platform !== "win32") spawnSync("pkill", ["-KILL", "-f", base]);
});

async function waitFor<T>(fn: () => T | undefined | null | false | Promise<T | undefined | null | false>, ms = 15_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function gated(name: string): NewJob {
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
  } as NewJob;
}
const release = (name: string) => fs.writeFileSync(path.join(base, name, "go"), "");

async function lists() {
  const checked = await Promise.all(
    listJobs(env.jobsRoot).map(async (job) => ({ job, liveness: await jobLiveness(job) })),
  );
  return listJobsForView(checked, { freshMs: 0 });
}
const names = (l: Awaited<ReturnType<typeof lists>>) => ({
  running: l.running.map((j) => j.job.spec.init.title),
  queued: l.queued.map((j) => j.job.spec.init.title),
  paused: l.paused.map((j) => j.job.spec.init.title),
});

describe("the views' lists for real jobs", () => {
  it("follow a job from the queue through a pause and a resume to its end, as its view does", async () => {
    const a = await startJob(env, gated("a"));
    const b = await startJob(env, gated("b"));
    // The first takes the only slot at once; the second waits.
    expect(names(await lists())).toEqual({ running: ["a"], queued: ["b"], paused: [] });
    expect((await lists()).queued[0].snapshot.queue).toEqual({ state: "queued", ahead: 0 });

    // b's view: it waits through the pause and the resume (`whenPaused: "wait"`), and ends normally.
    const seen: DownloadSnapshot[] = [];
    const watched = watchJob(b.dir, { onSnapshot: (s) => seen.push(s), pollMs: 50 });
    await waitFor(() => seen.some((s) => s.queue?.state === "queued"));
    expect(statusLine(seen.find((s) => s.queue)!).text).toBe("Queued · next");

    // a pauses once its tool has said how far it got: it keeps its percentage and loses its place as running.
    await waitFor(async () => (await lists()).running[0]?.snapshot.percent !== undefined);
    expect(await pauseJob(a.dir)).toBe("paused");
    const afterPause = await waitFor(async () => {
      const l = await lists();
      return l.paused.length === 1 && l.running.length === 1 ? l : undefined;
    });
    // a's pause freed the slot and b's worker started it.
    expect(names(afterPause)).toEqual({ running: ["b"], queued: [], paused: ["a"] });
    expect(statusLine(afterPause.paused[0].snapshot).text).toBe("Paused · 40%");

    // a resumed waits for the slot b holds.
    await resumeJob(env, a.dir);
    expect(names(await lists())).toEqual({ running: ["b"], queued: ["a"], paused: [] });

    release("b");
    const result = await watched;
    expect(result.outcome.ok).toBe(true);
    await waitFor(async () => (await lists()).running.some((j) => j.job.spec.init.title === "a"));
    release("a");
    await waitFor(async () => {
      const l = await lists();
      return l.running.length + l.queued.length + l.paused.length === 0;
    });
  }, 60_000);

  it("rejects a toast's watch (`whenPaused: reject`) once its waiting job is paused", async () => {
    await startJob(env, gated("a"));
    const b = await startJob(env, gated("b"));
    const watched = watchJob(b.dir, { pollMs: 50, whenPaused: "reject" });
    expect(await pauseJob(b.dir)).toBe("paused");
    await expect(watched).rejects.toBeInstanceOf(PausedJobError);
    const l = await lists();
    expect(l.paused[0].snapshot.queue).toEqual({ state: "paused" });
    expect(statusLine(l.paused[0].snapshot).text).toBe("Paused");
    release("a");
  }, 60_000);
});
