// tests/queue-actions.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { environment, shownToasts } from "@raycast/api";
import { JobResult, PAUSED_FILE, VideoJobSpec, createJobDir, jobsRoot, writeJsonAtomic } from "../src/lib/jobs/files";
import { batchesNotYetTold, closeBatch, openBatch } from "../src/lib/jobs/batch-notify";
import { resumeDownload } from "../src/views/queue-actions";

// Resume Download as the views run it, with the system notification caught: a resume is no look at the batches, so a
// batch that is over gets its notification from the settle the resume runs; and a job a resume under way still holds
// is not reported as resumed.

const posted = vi.hoisted(() => [] as string[][]);
vi.mock("../src/worker/notify", () => ({
  notify: async (title: string, message: string) => {
    posted.push([title, message]);
  },
}));

let root = "";

beforeEach(() => {
  posted.length = 0;
  shownToasts.length = 0;
  const support = fs.mkdtempSync(path.join(os.tmpdir(), "queue-actions-"));
  const assets = path.join(support, "assets");
  fs.mkdirSync(assets);
  // A worker that ends at once: a resumed job's start must not run anything.
  fs.writeFileSync(path.join(assets, "download-worker.cjs"), "process.exit(0);\n");
  environment.supportPath = support;
  environment.assetsPath = assets;
  root = jobsRoot(support);
  fs.mkdirSync(root, { recursive: true });
});

function spec(runId: string, batch?: VideoJobSpec["batch"]): VideoJobSpec {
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
    ...(batch ? { batch } : {}),
  };
}

/** A batch of one link whose job ended with no worker left to post the notification (a reboot, say). */
function batchOver(): void {
  openBatch(root, "b-1");
  closeBatch(root, "b-1", true);
  const dir = createJobDir(root, "a");
  writeJsonAtomic(
    path.join(dir, "job.json"),
    spec("a", { id: "b-1", size: 1, site: "example.com", oneAtATime: true, notify: true }),
  );
  writeJsonAtomic(path.join(dir, "result.json"), {
    schema: 1,
    runId: "a",
    finishedAt: Date.now(),
    savedCount: 1,
    outcome: { ok: true, value: { filePath: "/out/a.mp4", files: ["/out/a.mp4"] } },
    snapshot: {} as never,
  } satisfies JobResult);
}

/** An unrelated paused download, in no batch. */
function pausedJob(): string {
  const dir = createJobDir(root, "p");
  writeJsonAtomic(path.join(dir, "job.json"), spec("p"));
  writeJsonAtomic(path.join(dir, PAUSED_FILE), { schema: 1, at: Date.now(), reason: "user" });
  return dir;
}

describe("Resume Download and a batch that is over", () => {
  it("posts the batch's notification: a resume is no look at the batches", async () => {
    batchOver();
    const dir = pausedJob();
    await resumeDownload(dir);
    expect(shownToasts.at(-1)).toMatchObject({ style: "Success", title: "Download Resumed" });
    expect(posted).toEqual([["The Downloader", "Batch finished · 1 saved"]]);
    expect(batchesNotYetTold(root)).toEqual([]);
  });
});

describe("Resume Download of a job another resume holds", () => {
  it("says it is still paused, not resumed", async () => {
    const dir = pausedJob();
    // A resume that died a moment ago: its claim is fresh, and the job still reads as paused.
    fs.renameSync(path.join(dir, PAUSED_FILE), path.join(dir, "resuming.dead"));
    await resumeDownload(dir);
    expect(shownToasts.at(-1)).toMatchObject({
      style: "Failure",
      title: "Couldn't Resume Download",
      message: "It is still paused. Try again in a moment.",
    });
  });
});
