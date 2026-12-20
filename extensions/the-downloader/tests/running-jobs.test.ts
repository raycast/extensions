// tests/running-jobs.test.ts
import { describe, it, expect } from "vitest";
import { DownloadSession } from "../src/lib/download-session";
import { runningJobs, runningSubtitle } from "../src/lib/jobs/use-running-jobs";

const job = (runId: string, createdAt: number) => ({
  dir: `/jobs/${runId}`,
  spec: { runId, createdAt } as never,
  claimed: false,
  settled: false,
});

describe("running jobs", () => {
  it("keeps the running ones, oldest first", () => {
    const list = runningJobs([
      { job: job("c", 3), liveness: "running" },
      { job: job("a", 1), liveness: "running" },
      { job: job("b", 2), liveness: "finished" },
      { job: job("d", 4), liveness: "dead" },
    ]);
    expect(list.map((j) => j.spec.runId)).toEqual(["a", "c"]);
  });
  it("leads a playlist's row with the video it is on", () => {
    const session = new DownloadSession({ kind: "video", url: "https://e.com/l", folder: "/out" }, 0);
    session.ytdlp({ type: "item", index: 4, total: 12 } as never, 10);
    session.ytdlp({ type: "progress", progress: { percent: 61.4, downloadedBytes: 61, totalBytes: 100 } } as never, 20);
    expect(runningSubtitle(session.getSnapshot())).toBe("4 of 12 · Downloading 61%");
  });
  it("says Preparing before the first byte", () => {
    const session = new DownloadSession({ kind: "video", url: "https://e.com/v", folder: "/out" }, 0);
    expect(runningSubtitle(session.getSnapshot())).toBe("Preparing…");
  });
});
