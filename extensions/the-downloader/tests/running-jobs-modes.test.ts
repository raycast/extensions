import { describe, it, expect, vi } from "vitest";
import { shownToasts } from "@raycast/api";
import { DownloadSession } from "../src/lib/download-session";
import type { Job } from "../src/lib/jobs/client";
import type { JobResult } from "../src/lib/jobs/files";

const stops: { dir: string; resolve: (r: JobResult) => void }[] = [];
vi.mock("../src/lib/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  stopJob: (dir: string) => new Promise<JobResult>((resolve) => stops.push({ dir, resolve })),
}));

const { runningChanged, stopRunningJob, stopToast } = await import("../src/lib/jobs/use-running-jobs");

const init = { kind: "video" as const, url: "https://e.com/v", folder: "/out" };
function job(runId: string, percent?: number): Job {
  const session = new DownloadSession(init, 0);
  if (percent !== undefined) session.ytdlp({ type: "progress", progress: { percent } } as never, 10);
  return {
    dir: `/jobs/${runId}`,
    spec: { runId, createdAt: 0, init } as never,
    state: { snapshot: session.getSnapshot() } as never,
    claimed: false,
    settled: false,
  };
}

const result = (outcome: JobResult["outcome"]): JobResult => ({
  schema: 1,
  runId: "a",
  finishedAt: 1,
  savedCount: 0,
  outcome,
  snapshot: new DownloadSession(init, 0).getSnapshot(),
});

describe("runningChanged", () => {
  it("ignores progress when only the count is shown", () => {
    expect(runningChanged([job("a", 10)], [job("a", 60)], "count")).toBe(false);
  });
  it("updates the count when a job starts or ends", () => {
    expect(runningChanged([job("a", 10)], [job("a", 10), job("b")], "count")).toBe(true);
    expect(runningChanged([job("a", 10), job("b")], [job("b")], "count")).toBe(true);
  });
  it("follows progress when the jobs are shown", () => {
    expect(runningChanged([job("a", 10)], [job("a", 60)], "full")).toBe(true);
    expect(runningChanged([job("a", 10)], [job("a", 10)], "full")).toBe(false);
  });
});

describe("stopToast", () => {
  it("says how the job really ended", () => {
    expect(stopToast(result({ ok: false, error: { name: "AbortError", message: "Cancelled" } }))).toMatchObject({
      style: "Success",
      title: "Download Stopped",
    });
    expect(stopToast(result({ ok: true, value: { files: ["/out/v.mp4"], filePath: "/out/v.mp4" } }))).toMatchObject({
      style: "Success",
      title: "Download Finished",
    });
    expect(stopToast(result({ ok: false, error: { name: "Error", message: "HTTP Error 403" } }))).toMatchObject({
      style: "Failure",
      title: "Download Failed",
    });
  });
});

describe("stopRunningJob", () => {
  it("does nothing on a second press while a stop is under way", async () => {
    const first = stopRunningJob("/jobs/a");
    await stopRunningJob("/jobs/a");
    await vi.waitFor(() => expect(stops).toHaveLength(1));
    expect(shownToasts).toHaveLength(1);
    stops[0].resolve(result({ ok: false, error: { name: "AbortError", message: "Cancelled" } }));
    await first;
    expect(shownToasts[0]).toMatchObject({ style: "Success", title: "Download Stopped" });
    // Once it ended, Stop works again.
    const again = stopRunningJob("/jobs/a");
    await vi.waitFor(() => expect(stops).toHaveLength(2));
    stops[1].resolve(result({ ok: true, value: { files: [] } }));
    await again;
    expect(shownToasts[1]).toMatchObject({ title: "Download Finished" });
  });
});
