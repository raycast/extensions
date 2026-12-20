import { describe, expect, it, vi } from "vitest";
import type { Toast } from "@raycast/api";
import { DownloadSession, DownloadSnapshot } from "../src/lib/download-session";
import { statusLine } from "../src/lib/download-status";
import { PausedJobError } from "../src/lib/jobs/client";
import type { Job, Liveness } from "../src/lib/jobs/client";
import type { JobResult } from "../src/lib/jobs/files";
import { followQueue, noteStop, pausedToast, removedFromQueue } from "../src/lib/jobs/job-toasts";
import {
  JobLists,
  alreadyText,
  alreadyToolText,
  countsLine,
  countsOf,
  endedSince,
  listJobsForView,
  listsChanged,
  pauseAllTargets,
  pauseAllText,
  queueText,
  queueToastTitle,
  STILL_PAUSED,
  resumeAllText,
  resumeOrRaced,
  resumeVerdict,
  stillSnapshot,
  stopTitleFor,
  viewQueueActions,
} from "../src/lib/jobs/queue-view";
import { runningRow, stopToast } from "../src/lib/jobs/use-running-jobs";
import { AbortError } from "../src/lib/run";
import { parseDownloadsAtOnce } from "../src/lib/limits";

const init = { kind: "video" as const, url: "https://e.com/v", folder: "/out", title: "Talk" };

/** A snapshot 61% into a download, with a speed and a time left. */
function midway(o: Partial<DownloadSnapshot> = {}): DownloadSnapshot {
  const session = new DownloadSession(init, 0);
  session.ytdlp(
    {
      type: "progress",
      progress: { percent: 61.4, downloadedBytes: 61, totalBytes: 100, speed: 10, eta: 4 },
    } as never,
    10,
  );
  return { ...session.getSnapshot(), ...o };
}

function job(runId: string, createdAt: number, o: Partial<Job> & { kind?: string; live?: boolean } = {}): Job {
  const kind = o.kind ?? "video";
  return {
    dir: `/jobs/${runId}`,
    spec: {
      runId,
      createdAt,
      kind,
      init: { ...init, kind: kind === "gallery" ? "gallery" : "video" },
      options: o.live ? { live: {} } : {},
    } as never,
    claimed: false,
    settled: false,
    ...o,
  };
}

const checked = (...items: [Job, Liveness][]) => items.map(([j, liveness]) => ({ job: j, liveness }));
// Every queued job queued long ago, unless a test says otherwise.
const old = { queuedAgeOf: () => 60_000 };

describe("queueText", () => {
  it("says how many wait ahead, or that the job is next", () => {
    expect(queueText({ state: "queued", ahead: 2 })).toBe("Queued · 2 ahead");
    expect(queueText({ state: "queued", ahead: 0 })).toBe("Queued · next");
  });
  it("says how far a paused job got, or only that it is paused when it never ran", () => {
    expect(queueText({ state: "paused" }, midway())).toBe("Paused · 61%");
    expect(queueText({ state: "paused" }, new DownloadSession(init, 0).getSnapshot())).toBe("Paused");
    expect(queueText({ state: "paused" })).toBe("Paused");
  });
  it("counts a paused gallery's files", () => {
    const s = { ...new DownloadSession({ ...init, kind: "gallery" }, 0).getSnapshot(), items: 12, stage: "download" };
    expect(queueText({ state: "paused" }, s as DownloadSnapshot)).toBe("Paused · 12 files");
  });
  it("says why a job its site refused is held", () => {
    expect(queueText({ state: "paused", reason: "blocked" }, midway())).toBe(
      "Paused · the site is refusing downloads",
    );
  });
});

describe("statusLine of a waiting or paused job", () => {
  it("shows its place in the queue and no progress", () => {
    const line = statusLine(midway({ queue: { state: "queued", ahead: 2 } }));
    expect(line.text).toBe("Queued · 2 ahead");
    expect(line.text).not.toMatch(/Downloading/);
  });
  it("shows a paused job's percentage without a moving progress", () => {
    expect(statusLine(midway({ queue: { state: "paused" } })).text).toBe("Paused · 61%");
  });
  it("is unchanged for a running job", () => {
    expect(statusLine(midway()).text).toBe("Downloading 61%");
  });
});

describe("stillSnapshot", () => {
  it("drops the last run's speed and time left while the job waits or is paused", () => {
    const s = stillSnapshot(midway({ queue: { state: "paused" } }));
    expect(s.speed).toBeUndefined();
    expect(s.eta).toBeUndefined();
    expect(s.percent).toBeCloseTo(61.4);
  });
  it("leaves a running job's snapshot as it is", () => {
    const s = midway();
    expect(stillSnapshot(s)).toBe(s);
  });
});

describe("runningRow of a waiting or paused job", () => {
  it("has the queue line as subtitle and no speed", () => {
    expect(runningRow(midway({ queue: { state: "paused" } }), "e.com")).toEqual({
      title: "Talk",
      subtitle: "Paused · 61%",
    });
    expect(runningRow(midway({ queue: { state: "queued", ahead: 0 } }), "e.com").subtitle).toBe("Queued · next");
  });
});

describe("listJobsForView", () => {
  it("sorts the running, waiting and paused jobs into their lists, oldest first, with the overlay", () => {
    const lists = listJobsForView(
      checked(
        [job("c", 3), "queued"],
        [job("a", 1), "running"],
        [job("b", 2), "queued"],
        [job("d", 4, { paused: { schema: 1, at: 0, reason: "blocked" } }), "paused"],
        [job("e", 5), "finished"],
        [job("f", 6), "dead"],
      ),
      old,
    );
    expect(lists.running.map((j) => j.job.spec.runId)).toEqual(["a"]);
    expect(lists.queued.map((j) => [j.job.spec.runId, j.snapshot.queue])).toEqual([
      ["b", { state: "queued", ahead: 0 }],
      ["c", { state: "queued", ahead: 1 }],
    ]);
    expect(lists.paused[0].snapshot.queue).toEqual({ state: "paused", reason: "blocked" });
    expect(lists.running[0].snapshot.queue).toBeUndefined();
  });

  it("leaves out a job queued a moment ago, so one that starts at once never shows as Queued", () => {
    const fresh = listJobsForView(checked([job("a", 1), "queued"]), { queuedAgeOf: () => 200 });
    expect(fresh.queued).toEqual([]);
    expect(listJobsForView(checked([job("a", 1), "queued"]), { queuedAgeOf: () => 1500 }).queued).toHaveLength(1);
  });

  it("lists at once a fresh waiting job the view listed already (a paused job just resumed)", () => {
    const lists = listJobsForView(checked([job("a", 1), "queued"]), {
      queuedAgeOf: () => 10,
      shown: new Set(["a"]),
    });
    expect(lists.queued).toHaveLength(1);
  });
});

describe("listsChanged and endedSince", () => {
  const lists = (...items: [Job, Liveness][]) => listJobsForView(checked(...items), old);
  it("count mode follows the three numbers only", () => {
    const a = lists([job("a", 1), "running"], [job("b", 2), "queued"]);
    const b = lists([job("a", 1), "running"], [job("b", 2), "paused"]);
    expect(listsChanged(a, a, "count")).toBe(false);
    expect(listsChanged(a, b, "count")).toBe(true);
  });
  it("full mode follows a job's state", () => {
    const a = lists([job("a", 1), "queued"]);
    const b = lists([job("a", 1), "running"]);
    expect(listsChanged(a, b, "full")).toBe(true);
    expect(listsChanged(a, lists([job("a", 1), "queued"]), "full")).toBe(false);
  });
  it("a job that moves from the queue to running has not ended; one no longer listed has", () => {
    const a = lists([job("a", 1), "queued"]);
    expect(endedSince(a, lists([job("a", 1), "running"]))).toBe(false);
    expect(endedSince(a, lists())).toBe(true);
  });
});

describe("countsLine", () => {
  it("names each kind with jobs and leaves out the rest", () => {
    expect(countsLine({ running: 2, queued: 3, paused: 1 })).toBe("2 downloading · 3 queued · 1 paused");
    expect(countsLine({ running: 1, queued: 0, paused: 0 })).toBe("1 downloading");
    expect(countsLine({ running: 0, queued: 0, paused: 2 })).toBe("2 paused");
    expect(countsLine({ running: 0, queued: 0, paused: 0 })).toBeUndefined();
  });
  it("counts the lists", () => {
    const lists = listJobsForView(checked([job("a", 1), "running"], [job("b", 2), "queued"]), old);
    expect(countsOf(lists)).toEqual({ running: 1, queued: 1, paused: 0 });
  });
});

describe("viewQueueActions", () => {
  it("offers Start Now, Pause and Remove from Queue for a waiting job", () => {
    expect(viewQueueActions(midway({ queue: { state: "queued", ahead: 1 } }))).toEqual({
      pause: true,
      resume: false,
      startNow: true,
      stopTitle: "Remove from Queue",
    });
  });
  it("offers Resume and Stop for a paused job", () => {
    expect(viewQueueActions(midway({ queue: { state: "paused" } }))).toMatchObject({
      resume: true,
      pause: false,
      stopTitle: "Stop Download",
    });
  });
  it("offers Pause for a running video or gallery only", () => {
    expect(viewQueueActions(midway()).pause).toBe(true);
    expect(viewQueueActions({ ...midway(), kind: "website" }).pause).toBe(false);
    expect(viewQueueActions({ ...midway(), kind: "gallery" }).pause).toBe(true);
  });
  it("offers nothing for a recording or a download that ended", () => {
    expect(viewQueueActions({ ...midway(), live: { phase: "recording" } })).toMatchObject({ pause: false });
    expect(viewQueueActions({ ...midway(), status: "done" })).toMatchObject({ pause: false, resume: false });
  });
  it("words Stop by the job's state", () => {
    expect(stopTitleFor("queued")).toBe("Remove from Queue");
    expect(stopTitleFor("paused")).toBe("Stop Download");
    expect(stopTitleFor("running")).toBe("Stop Download");
  });
});

describe("pauseAllTargets", () => {
  it("takes the waiting jobs first, then the running ones that can pause, never a recording or a webpage", () => {
    const lists: JobLists = listJobsForView(
      checked(
        [job("a", 1), "running"],
        [job("rec", 2, { live: true }), "running"],
        [job("page", 3, { kind: "website" }), "running"],
        [job("q", 4, { kind: "website" }), "queued"],
        [job("p", 5), "paused"],
      ),
      old,
    );
    expect(pauseAllTargets(lists).map((j) => j.job.spec.runId)).toEqual(["q", "a"]);
  });
});

describe("resumeVerdict", () => {
  const youtube = {
    kind: "video",
    init: { ...init, url: "https://www.youtube.com/watch?v=x" },
    options: {},
    youtube: { cookiesFromBrowser: "firefox", session: "guest" },
  } as never;
  it("refuses a YouTube video while a cooldown runs, in the cooldown's words", async () => {
    const check = vi.fn(async () => ({ blocked: true as const, title: "YouTube Cooldown Active", message: "Wait." }));
    expect(await resumeVerdict(youtube, check)).toEqual({ ok: false, title: "YouTube Cooldown Active", message: "Wait." });
    expect(check).toHaveBeenCalledWith({ url: "https://www.youtube.com/watch?v=x", cookiesFromBrowser: "firefox" });
  });
  it("lets a YouTube video go once no cooldown runs", async () => {
    expect(await resumeVerdict(youtube, async () => ({ blocked: false }))).toEqual({ ok: true });
  });
  it("never asks about another site's job", async () => {
    const check = vi.fn(async () => ({ blocked: true as const, title: "t", message: "m" }));
    expect(await resumeVerdict(job("a", 1).spec, check)).toEqual({ ok: true });
    expect(check).not.toHaveBeenCalled();
  });
});

describe("the All toasts", () => {
  it("say how many were resumed and how many were not", () => {
    expect(resumeAllText(3, [])).toEqual({ ok: true, title: "Resumed 3 Downloads" });
    expect(resumeAllText(2, [{ title: "YouTube Cooldown Active", message: "Try again in 20 minutes." }])).toEqual({
      ok: true,
      title: "Resumed 2 Downloads",
      message: "1 not resumed. YouTube Cooldown Active: Try again in 20 minutes.",
    });
    expect(resumeAllText(0, [{ title: "T", message: "M" }])).toMatchObject({ ok: false, message: "T: M" });
  });
  it("say how many were paused", () => {
    expect(pauseAllText(1, 0)).toEqual({ ok: true, title: "Paused 1 Download" });
    expect(pauseAllText(2, 1)).toMatchObject({ ok: true, message: "1 couldn't be paused." });
    expect(pauseAllText(0, 2)).toMatchObject({ ok: false });
  });
});

describe("a download that runs, waits or is paused already", () => {
  it("is worded by its state in a toast", () => {
    expect(alreadyText("running").title).toBe("Already Downloading");
    expect(alreadyText("queued").title).toBe("Already in the Queue");
    expect(alreadyText("paused")).toEqual({
      title: "Download Paused",
      message: "This download is paused. Resume it in Download History.",
    });
  });
  it("and by an AI tool", () => {
    expect(alreadyToolText("queued")).toMatch(/already in the queue/);
    expect(alreadyToolText("paused")).toBe("This download is paused. Resume it in Download History.");
    expect(alreadyToolText("running")).toMatch(/already running/);
  });
});

describe("stopToast of a job that only waited", () => {
  const cancelled: JobResult = {
    schema: 1,
    runId: "a",
    finishedAt: 1,
    savedCount: 0,
    outcome: { ok: false, error: { name: "AbortError", message: "aborted" } },
    snapshot: new DownloadSession(init, 0).getSnapshot(),
  };
  it("says it was removed from the queue", () => {
    expect(stopToast(cancelled, undefined, { queued: true })).toMatchObject({ title: "Removed from Queue" });
    expect(stopToast(cancelled)).toMatchObject({ title: "Download Stopped" });
  });
});

describe("a command's toast", () => {
  const toast = () => ({ title: "Downloading Video from e.com", message: "0%" }) as unknown as Toast;

  it("says Queued while its job waits, and takes its words back once it runs", () => {
    const t = toast();
    const follow = followQueue(t, " from e.com");
    follow(midway({ queue: { state: "queued", ahead: 2 } }));
    expect(t.title).toBe("Queued · 2 ahead from e.com");
    expect(t.message).toBeUndefined();
    follow(midway({ queue: { state: "queued", ahead: 0 } }));
    expect(t.title).toBe("Queued · next from e.com");
    follow(midway());
    expect(t.title).toBe("Downloading Video from e.com");
    expect(t.message).toBe("0%");
  });

  it("is left alone for a job that starts at once", () => {
    const t = toast();
    followQueue(t)(midway());
    expect(t.title).toBe("Downloading Video from e.com");
    expect(queueToastTitle(midway())).toBeUndefined();
  });

  it("ends as a success-style Paused when the job is paused", () => {
    const t = toast();
    expect(pausedToast(t, new PausedJobError("a", "/jobs/a"))).toBe(true);
    expect(t).toMatchObject({ style: "Success", title: "Paused", message: "Resume it in Download History." });
    expect((t as unknown as { primaryAction: { title: string } }).primaryAction.title).toBe("Open Download History");
    expect(pausedToast(toast(), new Error("x"))).toBe(false);
  });

  it("says Removed from Queue for a job stopped while it waited, not for one stopped while it ran", () => {
    const waiting = new DownloadSession(init, 0);
    waiting.adopt(midway({ queue: { state: "queued", ahead: 1 } }));
    noteStop(waiting);
    // The last snapshot no longer says so by the time the stop's result comes.
    waiting.adopt(midway());
    expect(removedFromQueue(waiting, new AbortError())).toBe(true);

    const running = new DownloadSession(init, 0);
    running.adopt(midway());
    noteStop(running);
    expect(removedFromQueue(running, new AbortError())).toBe(false);
  });
});

describe("parseDownloadsAtOnce", () => {
  it("reads the dropdown's numbers", () => {
    expect(parseDownloadsAtOnce("1")).toBe(1);
    expect(parseDownloadsAtOnce("5")).toBe(5);
  });
  it("takes No Limit for no cap", () => {
    expect(parseDownloadsAtOnce("unlimited")).toBeNull();
  });
  it("falls back to 3 for a missing or unknown value", () => {
    expect(parseDownloadsAtOnce(undefined)).toBe(3);
    expect(parseDownloadsAtOnce("")).toBe(3);
    expect(parseDownloadsAtOnce("0")).toBe(3);
    expect(parseDownloadsAtOnce("lots")).toBe(3);
  });
});

describe("resumeOrRaced", () => {
  const notPaused = async () => {
    throw new Error("This download is not paused.");
  };
  it("takes a resume another command won as done", async () => {
    for (const now of ["queued", "running", "finished"] as Liveness[]) {
      expect(await resumeOrRaced(notPaused, async () => now)).toBeUndefined();
    }
  });
  it("says a job still held by another resume was not resumed", async () => {
    expect(await resumeOrRaced(notPaused, async () => "paused")).toEqual(STILL_PAUSED);
    expect(await resumeOrRaced(notPaused, async () => "dead")).toEqual(STILL_PAUSED);
  });
  it("resumes, and throws any other error", async () => {
    expect(await resumeOrRaced(async () => undefined, async () => "paused")).toBeUndefined();
    await expect(
      resumeOrRaced(
        async () => {
          throw new Error("disk full");
        },
        async () => "queued",
      ),
    ).rejects.toThrow("disk full");
  });
});
