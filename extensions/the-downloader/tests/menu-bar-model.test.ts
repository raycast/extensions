import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DownloadSession, DownloadSnapshot } from "../src/lib/download-session";
import type { HistoryEntry } from "../src/lib/history";
import type { Job, Liveness } from "../src/lib/jobs/client";
import type { JobLists, ListedJob } from "../src/lib/jobs/queue-view";
import {
  BACKGROUND_READ_BUDGET_MS,
  FIXED_TITLES,
  MENU_TITLE_MAX,
  actionGuardKey,
  distinct,
  entryTitle,
  firstReadPlan,
  hidesItem,
  hudText,
  jobActions,
  jobTitle,
  menuBarTitle,
  menuBarTooltip,
  menuModel,
  pickRecent,
  recentCandidates,
  shorten,
} from "../src/lib/menu-bar-model";
import { nothingOnDisk } from "../src/lib/menu-bar-disk";

const init = { kind: "video" as const, url: "https://www.e.com/v", folder: "/out", title: "Talk" };

/** A snapshot 61% into a download, at 10 B/s. */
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

function job(runId: string, o: { kind?: string; live?: boolean; paused?: Job["paused"] } = {}): Job {
  const kind = o.kind ?? "video";
  return {
    dir: `/jobs/${runId}`,
    spec: {
      runId,
      createdAt: 1,
      kind,
      init: { ...init, kind: kind === "gallery" ? "gallery" : kind === "website" ? "website" : "video" },
      options: o.live ? { live: {} } : {},
    } as never,
    claimed: false,
    settled: false,
    paused: o.paused,
  };
}

function listed(
  runId: string,
  liveness: Liveness,
  snapshot: DownloadSnapshot,
  o: Parameters<typeof job>[1] = {},
): ListedJob {
  return { job: job(runId, o), liveness, snapshot };
}

const running = (runId = "r", s: Partial<DownloadSnapshot> = {}, o: Parameters<typeof job>[1] = {}) =>
  listed(runId, "running", midway(s), o);
const queued = (runId = "q", ahead = 0) =>
  listed(runId, "queued", midway({ queue: { state: "queued", ahead }, speed: undefined, eta: undefined }));
const paused = (runId = "p", reason?: "blocked") =>
  listed(runId, "paused", midway({ queue: reason ? { state: "paused", reason } : { state: "paused" } }), {
    paused: { schema: 1, at: 0, reason: reason ?? "user" },
  });
const recording = (phase: "waiting" | "recording" | "finishing", runId = "rec") =>
  running(runId, { live: { phase, seconds: 83 }, percent: undefined }, { live: true });

const lists = (o: Partial<JobLists> = {}): JobLists => ({ running: [], queued: [], paused: [], ...o });

function entry(id: string, o: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id,
    url: "https://e.com/v",
    kind: "video",
    status: "done",
    title: `Video ${id}`,
    folder: "/out",
    filePath: `/out/${id}.mp4`,
    startedAt: 0,
    finishedAt: Number(id.replace(/\D/g, "")) || 0,
    ...o,
  };
}

describe("menuBarTitle", () => {
  it("is empty when idle", () => {
    expect(menuBarTitle(lists(), true)).toBeUndefined();
  });
  it("shows the percentage of the one running download", () => {
    expect(menuBarTitle(lists({ running: [running()] }), true)).toBe("61%");
  });
  it("shows a count for one running download that has no percentage yet, or is finishing", () => {
    expect(menuBarTitle(lists({ running: [running("r", { percent: undefined })] }), true)).toBe("1");
    expect(menuBarTitle(lists({ running: [running("r", { stage: "process" })] }), true)).toBe("1");
    expect(menuBarTitle(lists({ running: [running("r", { stage: "prepare" })] }), true)).toBe("1");
  });
  it("counts the downloads that run and wait when there are several", () => {
    expect(menuBarTitle(lists({ running: [running("a"), running("b")], queued: [queued()] }), true)).toBe("3");
    // One runs, one waits: the count, not the one's percentage.
    expect(menuBarTitle(lists({ running: [running()], queued: [queued()] }), true)).toBe("2");
  });
  it("counts waiting downloads alone", () => {
    expect(menuBarTitle(lists({ queued: [queued("a"), queued("b", 1)] }), true)).toBe("2");
  });
  it("is empty when only paused downloads are left", () => {
    expect(menuBarTitle(lists({ paused: [paused()] }), true)).toBeUndefined();
  });
  it("counts a recording, which has no percentage", () => {
    expect(menuBarTitle(lists({ running: [recording("recording")] }), true)).toBe("1");
  });
  it("is empty with Show Progress in Menu Bar off", () => {
    expect(menuBarTitle(lists({ running: [running()] }), false)).toBeUndefined();
    expect(menuBarTitle(lists({ running: [running("a"), running("b")] }), false)).toBeUndefined();
  });
});

describe("menuBarTooltip", () => {
  it("is the form's count line", () => {
    expect(menuBarTooltip(lists({ running: [running()], queued: [queued("a"), queued("b", 1)], paused: [paused()] }))).toBe(
      "1 downloading · 2 queued · 1 paused",
    );
  });
  it("says when nothing downloads", () => {
    expect(menuBarTooltip(lists())).toBe("No downloads");
  });
});

describe("hidesItem", () => {
  it("hides the item only when idle and Hide When Idle is on", () => {
    expect(hidesItem(lists(), true)).toBe(true);
    expect(hidesItem(lists(), false)).toBe(false);
    expect(hidesItem(lists({ paused: [paused()] }), true)).toBe(false);
    expect(hidesItem(lists({ queued: [queued()] }), true)).toBe(false);
  });
});

describe("shorten and distinct", () => {
  it("cuts a long title to fit a menu, on one line", () => {
    const long = "A very long title of a talk about many things\nwith a second line";
    const cut = shorten(long);
    expect(cut.length).toBeLessThanOrEqual(MENU_TITLE_MAX);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toMatch(/\n/);
    expect(shorten("  Short  ")).toBe("Short");
  });
  it("numbers repeats, and keeps clear of titles already taken", () => {
    expect(distinct(["A", "B", "A", "A"])).toEqual(["A", "B", "A (2)", "A (3)"]);
    expect(distinct(["Download…"], ["Download…"])).toEqual(["Download… (2)"]);
  });
});

describe("jobActions", () => {
  const kinds = (l: ListedJob) => jobActions(l).map((a) => a.title);
  it("offers a running video Pause Download and Stop Download", () => {
    expect(kinds(running())).toEqual(["Pause Download", "Stop Download"]);
  });
  it("offers a running webpage no pause (canPause)", () => {
    expect(kinds(running("w", {}, { kind: "website" }))).toEqual(["Stop Download"]);
  });
  it("offers a running gallery a pause", () => {
    expect(kinds(running("g", {}, { kind: "gallery" }))).toEqual(["Pause Download", "Stop Download"]);
  });
  it("offers a waiting job Start Now, Pause Download and Remove from Queue", () => {
    expect(kinds(queued())).toEqual(["Start Now", "Pause Download", "Remove from Queue"]);
  });
  it("offers a paused job Resume Download and Stop Download, also when its site's block holds it", () => {
    expect(kinds(paused())).toEqual(["Resume Download", "Stop Download"]);
    expect(kinds(paused("p", "blocked"))).toEqual(["Resume Download", "Stop Download"]);
  });
  it("offers a recording Stop and Save only: never a discard, never a pause", () => {
    expect(kinds(recording("recording"))).toEqual(["Stop and Save"]);
    // Its state not written yet: still only the stop that keeps what is recorded.
    expect(kinds(running("x", { live: undefined }, { live: true }))).toEqual(["Stop and Save"]);
  });
  it("offers a recording that waits for its stream Cancel Waiting, and one being saved nothing", () => {
    expect(kinds(recording("waiting"))).toEqual(["Cancel Waiting"]);
    expect(kinds(recording("finishing"))).toEqual([]);
  });
});

describe("jobTitle", () => {
  it("is History's row on one line", () => {
    expect(jobTitle(running())).toBe("Talk · Downloading 61% · 10 B/s");
    expect(jobTitle(queued("q", 2))).toBe("Talk · Queued · 2 ahead");
    expect(jobTitle(paused())).toBe("Talk · Paused · 61%");
    expect(jobTitle(paused("p", "blocked"))).toBe("Talk · Paused · the site is refusing downloads");
    expect(jobTitle(recording("recording"))).toBe("Recording · Talk · 0:01:23 · 61 B");
  });
  it("shortens the download's title and falls back to the site", () => {
    const long = running("l", { title: "x".repeat(200) });
    expect(jobTitle(long).split(" · ")[0].length).toBeLessThanOrEqual(MENU_TITLE_MAX);
    expect(jobTitle(running("n", { title: undefined }))).toMatch(/^e\.com · /);
  });
});

describe("Recent", () => {
  it("takes finished downloads with a file, newest first", () => {
    const list = [
      entry("e1"),
      entry("e3"),
      entry("e2", { status: "failed" }),
      entry("e4", { filePath: undefined }),
      entry("e5"),
    ];
    expect(recentCandidates(list).map((e) => e.id)).toEqual(["e5", "e3", "e1"]);
  });
  it("lists at most five whose files exist", () => {
    const list = recentCandidates(Array.from({ length: 9 }, (_, i) => entry(`e${i + 1}`)));
    const gone = new Set(["/out/e9.mp4", "/out/e7.mp4"]);
    const picked = pickRecent(list, (p) => !gone.has(p));
    expect(picked.map((e) => e.id)).toEqual(["e8", "e6", "e5", "e4", "e3"]);
    // Not checked is not there.
    expect(pickRecent(list, () => undefined)).toEqual([]);
  });
  it("names an entry by its title, its file, or its site", () => {
    expect(entryTitle(entry("e1"))).toBe("Video e1");
    expect(entryTitle(entry("e1", { title: undefined }))).toBe("e1");
    expect(entryTitle(entry("e1", { title: undefined, filePath: undefined }))).toBe("e.com");
  });
});

describe("menuModel", () => {
  const base = { recent: [], hideWhenIdle: false, showProgress: true };
  it("lists the sections that have jobs, each job with its actions", () => {
    const model = menuModel({ ...base, lists: lists({ running: [running()], paused: [paused()] }) });
    expect(model.sections.map((s) => s.title)).toEqual(["Downloading", "Paused"]);
    expect(model.sections[1].jobs[0]).toMatchObject({
      dir: "/jobs/p",
      liveness: "paused",
      blocked: false,
      title: "Talk · Paused · 61%",
    });
    expect(model.pauseAll).toBe(true);
    expect(model.resumeAll).toBe(true);
    expect(model.item).toEqual({ title: "61%", tooltip: "1 downloading · 1 paused" });
  });
  it("offers Pause All only for what can be paused, and Resume All only with a paused job", () => {
    const model = menuModel({ ...base, lists: lists({ running: [recording("recording")] }) });
    expect(model.pauseAll).toBe(false);
    expect(model.resumeAll).toBe(false);
  });
  it("makes two jobs with the same title two distinct items, and a recent file a third", () => {
    const model = menuModel({
      ...base,
      lists: lists({ paused: [paused("a"), paused("b")] }),
      recent: recentCandidates([entry("e1", { title: "Talk · Paused · 61%" })]),
    });
    const titles = [...model.sections.flatMap((s) => s.jobs.map((j) => j.title)), ...model.recent.map((r) => r.title)];
    expect(titles).toEqual(["Talk · Paused · 61%", "Talk · Paused · 61% (2)", "Talk · Paused · 61% (3)"]);
    expect(new Set(model.sections[0].jobs.map((j) => j.key)).size).toBe(2);
  });
  it("never gives a download the title of one of the menu's own items", () => {
    const model = menuModel({ ...base, lists: lists(), recent: recentCandidates([entry("e1", { title: "Download…" })]) });
    expect(model.recent[0].title).toBe("Download… (2)");
    expect(Object.values(FIXED_TITLES)).toContain("Download…");
  });
  it("marks a job its site's block holds", () => {
    const model = menuModel({ ...base, lists: lists({ paused: [paused("p", "blocked")] }) });
    expect(model.sections[0].jobs[0].blocked).toBe(true);
  });
  it("renders nothing when idle with Hide When Idle on, and the icon otherwise", () => {
    expect(menuModel({ ...base, hideWhenIdle: true, lists: lists() }).item).toBeUndefined();
    expect(menuModel({ ...base, lists: lists() }).item).toEqual({ title: undefined, tooltip: "No downloads" });
    expect(menuModel({ ...base, hideWhenIdle: true, lists: lists({ paused: [paused()] }) }).item).toEqual({
      title: undefined,
      tooltip: "1 paused",
    });
  });
});

describe("hudText", () => {
  it("is the title, with the reason when something did not work", () => {
    expect(hudText({ ok: true, title: "Download Paused", message: "Its partial files are kept for the resume." })).toBe(
      "Download Paused",
    );
    expect(hudText({ ok: false, title: "Couldn't Pause Download", message: "This download can't be paused." })).toBe(
      "Couldn't Pause Download · This download can't be paused.",
    );
    expect(hudText({ ok: true, title: "Download Resumed", message: "Queued · 2 ahead" }, { always: true })).toBe(
      "Download Resumed · Queued · 2 ahead",
    );
    expect(hudText({ ok: true, title: "Download Resumed" }, { always: true })).toBe("Download Resumed");
  });
});

describe("nothingOnDisk", () => {
  const roots: string[] = [];
  const root = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "menu-bar-"));
    roots.push(dir);
    return dir;
  };
  afterEach(() => {
    for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });
  it("is true without a jobs folder, and with only settled jobs and told batches", () => {
    expect(nothingOnDisk(path.join(os.tmpdir(), "menu-bar-none", String(Date.now())))).toBe(true);
    const r = root();
    fs.writeFileSync(path.join(r, "queue.json"), "{}");
    fs.mkdirSync(path.join(r, "job1"));
    fs.writeFileSync(path.join(r, "job1", "settled"), "");
    fs.mkdirSync(path.join(r, "batch-1"));
    fs.writeFileSync(path.join(r, "batch-1", "notified"), "");
    expect(nothingOnDisk(r)).toBe(true);
  });
  it("is false with a job that is not settled, or a batch not yet told", () => {
    const r = root();
    fs.mkdirSync(path.join(r, "job1"));
    expect(nothingOnDisk(r)).toBe(false);
    const b = root();
    fs.mkdirSync(path.join(b, "batch-1"));
    expect(nothingOnDisk(b)).toBe(false);
  });
});

describe("the model's imports", () => {
  it("reach neither Raycast nor React", async () => {
    const { buildWorker } = await import("../scripts/build-worker.mjs");
    await expect(
      buildWorker({ entry: path.resolve("src/lib/menu-bar-model.ts"), write: false }),
    ).resolves.toBeDefined();
  });
});

describe("actionGuardKey", () => {
  it("guards each action of each job apart, and never a stop", () => {
    expect(actionGuardKey("pause", "/j/a")).not.toBe(actionGuardKey("resume", "/j/a"));
    expect(actionGuardKey("pause", "/j/a")).not.toBe(actionGuardKey("pause", "/j/b"));
    expect(actionGuardKey("pause", "/j/a")).toBe(actionGuardKey("pause", "/j/a"));
    for (const kind of ["stop", "cancelWaiting", "stopAndSave"] as const) expect(actionGuardKey(kind, "/j/a")).toBeUndefined();
  });
});

describe("firstReadPlan", () => {
  it("keeps a background run's whole first read within its budget, and waits for nothing", () => {
    const plan = firstReadPlan(true);
    expect(plan.waitForJustQueued).toBe(false);
    expect(plan.settleMs + plan.livenessMs(plan.settleMs)).toBeLessThanOrEqual(BACKGROUND_READ_BUDGET_MS);
    expect(plan.livenessMs(BACKGROUND_READ_BUDGET_MS + 500)).toBe(0);
    expect(BACKGROUND_READ_BUDGET_MS).toBeLessThanOrEqual(4500);
  });
  it("lets a run with the menu open wait for a job queued a moment ago", () => {
    expect(firstReadPlan(false).waitForJustQueued).toBe(true);
  });
});
