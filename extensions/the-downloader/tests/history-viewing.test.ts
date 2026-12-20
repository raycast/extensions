import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeBatch, openBatch } from "../src/lib/jobs/batch-notify";
import { JobEnv, stopJob } from "../src/lib/jobs/client";
import { PAUSED_FILE, VIEW_FILE, VideoJobSpec, createJobDir, writeJsonAtomic } from "../src/lib/jobs/files";
import { RunningMode, createJobPoller, markViewed } from "../src/lib/jobs/job-poll";
import { settleFinishedJobs } from "../src/lib/jobs/settle";

// Download History ends a batch's last download (Stop Download on a paused one, which has no worker) while another
// settle, the menu bar's, races it: the batch gets no notification, as the README promises. Real job folders.

function spec(runId: string): VideoJobSpec {
  const url = `https://example.com/${runId}`;
  return {
    schema: 1,
    runId,
    key: runId,
    kind: "video",
    createdAt: Date.now(),
    init: { kind: "video", url, folder: "/out" },
    binaryPath: "/bin/yt-dlp",
    options: { url, format: "best#mp4", outputTemplate: "/out/%(title)s.%(ext)s", ffmpegPath: "ffmpeg" },
    list: false,
    noun: "video",
    verb: "Run",
    notify: false,
    batch: { id: "b-1", size: 2, site: "example.com", oneAtATime: true, notify: true },
  };
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "history-viewing-"));
  const env: JobEnv = { jobsRoot: root, workerPath: "/nowhere/worker.cjs", maxAtOnce: 3 };
  openBatch(root, "b-1");
  // One job of the batch saved already; the last one paused.
  const done = createJobDir(root, "a");
  writeJsonAtomic(path.join(done, "job.json"), spec("a"));
  writeJsonAtomic(path.join(done, "result.json"), {
    schema: 1,
    runId: "a",
    finishedAt: Date.now(),
    savedCount: 1,
    outcome: { ok: true, value: { filePath: "/out/a.mp4", files: ["/out/a.mp4"] } },
    snapshot: {} as never,
  });
  const paused = createJobDir(root, "b");
  writeJsonAtomic(path.join(paused, "job.json"), spec("b"));
  writeJsonAtomic(path.join(paused, PAUSED_FILE), { schema: 1, at: Date.now(), reason: "user" });
  closeBatch(root, "b-1", true);

  const posted: string[] = [];
  const settle = (o: { viewing: boolean } = { viewing: false }) =>
    settleFinishedJobs(env, Date.now(), {
      seen: o.viewing ? () => true : undefined,
      notify: async (_title, message) => {
        posted.push(message);
      },
    });
  const history = (mode: RunningMode = "full") =>
    createJobPoller(mode, { env: () => env, settle: async (o) => void (await settle(o)) });
  const poll = (p: ReturnType<typeof history>) => p.poll({ active: () => true, onLists: () => undefined });
  return { root, env, paused, posted, settle, history, poll };
}

describe("a batch ended in Download History", () => {
  it("gets no notification when another settle comes first", async () => {
    const t = setup();
    const history = t.history();
    await t.poll(history);
    expect(fs.existsSync(path.join(t.paused, VIEW_FILE))).toBe(true);
    // Stop Download on the paused last job: its result is written here, with no worker to post anything.
    await stopJob(t.paused, { mode: "cancel" });
    // The menu bar's run (or a background one) settles first, not as a viewer.
    await t.settle();
    expect(t.posted).toEqual([]);
    // History's next poll sees the job gone, and its settle marks the batch as told.
    await t.poll(history);
    await t.settle();
    // Long after History was closed, nothing comes either.
    await settleFinishedJobs(t.env, Date.now() + 60_000, {
      notify: async (_t, m) => void t.posted.push(m),
    });
    expect(t.posted).toEqual([]);
  });

  it("gets its notification when no Download History shows it", async () => {
    const t = setup();
    await stopJob(t.paused, { mode: "cancel" });
    await t.settle();
    expect(t.posted).toEqual(["Batch finished · 1 saved"]);
  });

  it("gets it when only the Download form's count looks at the jobs", async () => {
    const t = setup();
    const form = t.history("count");
    await t.poll(form);
    expect(fs.existsSync(path.join(t.paused, VIEW_FILE))).toBe(false);
    await stopJob(t.paused, { mode: "cancel" });
    await t.settle();
    expect(t.posted).toEqual(["Batch finished · 1 saved"]);
  });

  it("stops marking a job once History no longer lists it", async () => {
    const t = setup();
    const history = t.history();
    await t.poll(history);
    await stopJob(t.paused, { mode: "cancel" });
    await t.poll(history);
    const file = path.join(t.paused, VIEW_FILE);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(file, old, old);
    history.keepViewed();
    expect(fs.statSync(file).mtimeMs).toBeLessThan(Date.now() - 30_000);
  });
});

describe("markViewed", () => {
  it("makes and refreshes the viewing file, and never throws or makes a folder", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mark-viewed-"));
    const dir = path.join(root, "job");
    fs.mkdirSync(dir);
    const gone = path.join(root, "gone");
    expect(() => markViewed([dir, gone])).not.toThrow();
    expect(fs.existsSync(path.join(dir, VIEW_FILE))).toBe(true);
    expect(fs.existsSync(gone)).toBe(false);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, VIEW_FILE), old, old);
    markViewed([dir]);
    expect(Date.now() - fs.statSync(path.join(dir, VIEW_FILE)).mtimeMs).toBeLessThan(5_000);
  });
});
