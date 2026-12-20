import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shownToasts } from "@raycast/api";
import { DownloadSession } from "../src/lib/download-session";
import type { Job } from "../src/lib/jobs/client";
import type { JobResult } from "../src/lib/jobs/files";

const stops: { dir: string; mode?: string; resolve: (r: JobResult) => void }[] = [];
vi.mock("../src/lib/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  stopJob: (dir: string, o?: { mode?: string }) =>
    new Promise<JobResult>((resolve) => stops.push({ dir, mode: o?.mode, resolve })),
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

  it("passes the mode, a cancel by default, and lets a discard follow a save under way", async () => {
    stops.length = 0;
    const saving = stopRunningJob("/jobs/b", "finish");
    await vi.waitFor(() => expect(stops).toHaveLength(1));
    expect(stops[0].mode).toBe("finish");
    // A second Stop and Save does nothing; a Discard Recording still goes through.
    await stopRunningJob("/jobs/b", "finish");
    const discarding = stopRunningJob("/jobs/b");
    await vi.waitFor(() => expect(stops).toHaveLength(2));
    expect(stops[1].mode).toBe("cancel");
    stops[1].resolve(result({ ok: false, error: { name: "AbortError", message: "Cancelled" } }));
    stops[0].resolve(result({ ok: false, error: { name: "AbortError", message: "Cancelled" } }));
    await Promise.all([saving, discarding]);
  });

  it("does not start saving once a discard is under way: that discard is what happens", async () => {
    stops.length = 0;
    const toasts = shownToasts.length;
    const discarding = stopRunningJob("/jobs/c", "cancel");
    await vi.waitFor(() => expect(stops).toHaveLength(1));
    await stopRunningJob("/jobs/c", "finish");
    // No save started, and no toast saying one is: the discard's own toast stays.
    expect(stops).toHaveLength(1);
    expect(shownToasts).toHaveLength(toasts + 1);
    stops[0].resolve(result({ ok: false, error: { name: "AbortError", message: "aborted" } }));
    await discarding;
  });

  it("takes a Stop and Save after a discard asked for elsewhere as that discard", async () => {
    stops.length = 0;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "job-"));
    fs.writeFileSync(path.join(dir, "stop"), "cancel");
    const saving = stopRunningJob(dir, "finish");
    await vi.waitFor(() => expect(stops).toHaveLength(1));
    expect(stops[0].mode).toBe("cancel");
    stops[0].resolve(result({ ok: false, error: { name: "AbortError", message: "aborted" } }));
    await saving;
  });
});

describe("stopToast for a recording", () => {
  const spec = { kind: "video", list: false, noun: "video", verb: "Download", init, options: { live: {} } } as never;
  it("says the recording was saved, as the outcome words it", () => {
    const value = {
      files: ["/out/ISS.mp4"],
      filePath: "/out/ISS.mp4",
      live: { endedBy: "finish", leftovers: [], seconds: 41 },
    };
    expect(stopToast(result({ ok: true, value } as never), spec)).toEqual({
      style: "Success",
      title: "Recording Saved",
      message: "ISS.mp4 · 0:00:41",
    });
  });
  it("says where a recording that could not be converted was kept", () => {
    const error = { name: "FinishError", message: "x", kept: ["/out/ISS.mp4.part"] } as const;
    expect(stopToast(result({ ok: false, error }), spec)).toMatchObject({ style: "Failure", title: "Recording Kept" });
  });
  it("says a discarded recording was cancelled", () => {
    expect(stopToast(result({ ok: false, error: { name: "AbortError", message: "aborted" } }), spec)).toMatchObject({
      style: "Success",
      title: "Cancelled",
    });
  });
});
