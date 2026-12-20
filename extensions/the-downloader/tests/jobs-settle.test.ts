// tests/jobs-settle.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorage } from "@raycast/api";
import { DownloadSession } from "../src/lib/download-session";
import { loadHistory } from "../src/lib/history";
import { EMPTY_CLEANUP } from "../src/lib/ytdlp";
import { YOUTUBE_COOLDOWN_MS } from "../src/lib/limit-constants";
import {
  RATE_LIMIT_STORAGE_KEY,
  RESERVATION_MAX_HOLD_MS,
  settleReservation,
  settleYouTubeReservation,
} from "../src/lib/rate-limit";
import {
  CLAIMED_FILE,
  JOB_FILE,
  JobSpec,
  JobReservation,
  JobResult,
  RESULT_FILE,
  STATE_FILE,
  VIEW_FILE,
  VideoJobSpec,
  createJobDir,
  touch,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { INTERRUPTED_MESSAGE, JobEnv, claimResult, readJob } from "../src/lib/jobs/client";
import {
  CLAIM_STALE_MS,
  KEEP_SETTLED_MS,
  settleClaimed,
  settleFinishedJobs,
  settledOutcome,
} from "../src/lib/jobs/settle";

let root = "";
let env: JobEnv;

beforeEach(async () => {
  await LocalStorage.clear();
  root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-settle-")), "jobs");
  fs.mkdirSync(root, { recursive: true });
  env = { jobsRoot: root, workerPath: path.join(root, "unused-worker.cjs") };
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Outcome = JobResult["outcome"];

const okFile = (filePath: string): Outcome => ({ ok: true, value: { filePath, files: [filePath] } });
const failed = (message: string): Outcome => ({ ok: false, error: { name: "Error", message } });
const aborted = (): Outcome => ({ ok: false, error: { name: "AbortError", message: "Cancelled" } });
const interrupted = (): Outcome => ({ ok: false, error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE } });

type StoredRateState = {
  guest: number[];
  account: number[];
  reservations?: { id: string; bucket: string; count: number; expiresAt: number }[];
  cooldownUntil?: { guest?: number; account?: number };
  settled?: string[];
};

async function readRateState(): Promise<StoredRateState> {
  const raw = await LocalStorage.getItem<string>(RATE_LIMIT_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as StoredRateState) : { guest: [], account: [] };
}

async function seedReservation(r: JobReservation): Promise<void> {
  const state = await readRateState();
  state.reservations = [...(state.reservations ?? []), { ...r, expiresAt: Date.now() + 60 * 60 * 1000 }];
  await LocalStorage.setItem(RATE_LIMIT_STORAGE_KEY, JSON.stringify(state));
}

/** A job folder whose worker wrote its result: job.json, state.json and result.json, written by hand. */
function finished(
  base: string,
  o: {
    runId: string;
    outcome: Outcome;
    savedCount: number;
    finishedAt: number;
    reservation?: JobReservation;
    youtube?: VideoJobSpec["youtube"];
    list?: boolean;
  },
): string {
  const folder = "/out";
  const url = "https://www.youtube.com/watch?v=abc123";
  const createdAt = o.finishedAt - 60_000;
  const init = { kind: "video" as const, url, folder, title: "Clip", format: "1080p · MP4" };
  const spec: VideoJobSpec = {
    schema: 1,
    runId: o.runId,
    key: `key-${o.runId}`,
    kind: "video",
    createdAt,
    init,
    binaryPath: "/bin/false",
    options: { url, format: "best", outputTemplate: path.join(folder, "%(title)s.%(ext)s"), ffmpegPath: "ffmpeg" },
    list: o.list ?? false,
    noun: "video",
    verb: "Download",
    reservation: o.reservation,
    youtube: o.youtube,
    notify: false,
  };
  const snapshot = new DownloadSession(init, createdAt).getSnapshot();
  const dir = createJobDir(base, o.runId);
  writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  writeJsonAtomic(path.join(dir, STATE_FILE), {
    schema: 1,
    runId: o.runId,
    worker: { pid: 999_999, startedAt: "" },
    heartbeatAt: o.finishedAt,
    snapshot,
    savedCount: o.savedCount,
    children: [],
    cleanup: EMPTY_CLEANUP,
  });
  const result: JobResult = {
    schema: 1,
    runId: o.runId,
    finishedAt: o.finishedAt,
    savedCount: o.savedCount,
    outcome: o.outcome,
    snapshot,
  };
  writeJsonAtomic(path.join(dir, RESULT_FILE), result);
  return dir;
}

const guestJob = (runId: string, reservation: JobReservation, finishedAt = Date.now()) => ({
  runId,
  outcome: okFile("/out/Clip (a).mp4"),
  savedCount: 1,
  finishedAt,
  reservation,
  youtube: { session: "guest" as const },
});

describe("settleFinishedJobs", () => {
  it("records a finished job once and counts it at its finish time", async () => {
    const finishedAt = Date.parse("2026-12-20T10:00:00Z");
    const now = finishedAt + 3 * 60 * 60 * 1000;
    await seedReservation({ id: "res-1", bucket: "guest", count: 1 });
    finished(root, guestJob("run-1", { id: "res-1", bucket: "guest", count: 1 }, finishedAt));
    const settled = await settleFinishedJobs(env, now);
    expect(settled).toHaveLength(1);
    const history = await loadHistory();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: "run-1", status: "done", filePath: "/out/Clip (a).mp4", finishedAt });
    const state = await readRateState();
    expect(state.guest).toEqual([finishedAt]);
    expect(state.reservations ?? []).toEqual([]);
    expect(await settleFinishedJobs(env, now)).toEqual([]);
    expect(await loadHistory()).toHaveLength(1);
  });

  it("lets only one of two commands settle a job", async () => {
    finished(root, guestJob("run-1", { id: "res-1", bucket: "guest", count: 1 }));
    const [a, b] = await Promise.all([settleFinishedJobs(env), settleFinishedJobs(env)]);
    expect(a.length + b.length).toBe(1);
    expect((await readRateState()).guest).toHaveLength(1);
    expect(await loadHistory()).toHaveLength(1);
  });

  it("leaves a job its command is still watching", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: Date.now(),
    });
    touch(path.join(dir, "watching"));
    expect(await settleFinishedJobs(env)).toEqual([]);
    expect(await settleFinishedJobs(env, Date.now() + 6000)).toHaveLength(1);
  });

  it("starts the cooldown at the time the block happened", async () => {
    const finishedAt = Date.parse("2026-12-20T10:00:00Z");
    finished(root, {
      runId: "run-1",
      outcome: failed("ERROR: Sign in to confirm you’re not a bot"),
      savedCount: 0,
      finishedAt,
      youtube: { session: "guest" },
    });
    const [settled] = await settleFinishedJobs(env, finishedAt + 5 * 60 * 60 * 1000);
    expect(settled.outcome.title).toBe("YouTube Rate Limit");
    expect((await readRateState()).cooldownUntil?.guest).toBe(finishedAt + YOUTUBE_COOLDOWN_MS.guest);
    expect((await loadHistory())[0]).toMatchObject({ status: "failed" });
  });

  it("does not record a stopped download but still releases its reservation", async () => {
    await seedReservation({ id: "res-1", bucket: "guest", count: 5 });
    finished(root, {
      runId: "run-1",
      outcome: aborted(),
      savedCount: 2,
      finishedAt: Date.now(),
      list: true,
      reservation: { id: "res-1", bucket: "guest", count: 5 },
      youtube: { session: "guest" },
    });
    await settleFinishedJobs(env);
    expect(await loadHistory()).toEqual([]);
    const state = await readRateState();
    expect(state.guest).toHaveLength(2);
    expect(state.reservations ?? []).toEqual([]);
  });

  it("counts a reservation once when it is settled twice", async () => {
    const r = { id: "res-1", bucket: "guest" as const, count: 1 };
    await settleReservation(r, 1, 1000);
    await settleReservation(r, 1, 2000);
    expect((await readRateState()).guest).toEqual([1000]);
  });

  it("counts a reservation once when its owner settles it first and a later command settles it again", async () => {
    const r = { id: "res-1", bucket: "guest" as const, count: 1 };
    await seedReservation(r);
    const now = Date.now();
    await settleYouTubeReservation({ reservationId: "res-1", actualCount: 1, now });
    await settleReservation(r, 1, now + 1000);
    const state = await readRateState();
    expect(state.guest).toEqual([now]);
    expect(state.reservations ?? []).toEqual([]);
  });

  it("counts a reservation once when a later command settles it before its owner does", async () => {
    const r = { id: "res-1", bucket: "guest" as const, count: 1 };
    await seedReservation(r);
    const now = Date.now();
    await settleReservation(r, 1, now);
    await settleYouTubeReservation({ reservationId: "res-1", actualCount: 1, now: now + 1000 });
    const state = await readRateState();
    expect(state.guest).toEqual([now]);
    expect(state.reservations ?? []).toEqual([]);
  });

  it("records an interrupted job as failed at its finish time and settles its reservation", async () => {
    const finishedAt = Date.now() - 10 * 60 * 1000;
    await seedReservation({ id: "res-1", bucket: "guest", count: 3 });
    finished(root, {
      runId: "run-1",
      outcome: interrupted(),
      savedCount: 1,
      finishedAt,
      list: true,
      reservation: { id: "res-1", bucket: "guest", count: 3 },
      youtube: { session: "guest" },
    });
    const [settled] = await settleFinishedJobs(env);
    expect(settled.outcome).toMatchObject({ status: "failed", title: "Download Interrupted" });
    expect((await loadHistory())[0]).toMatchObject({ id: "run-1", status: "failed", finishedAt });
    const state = await readRateState();
    expect(state.guest).toEqual([finishedAt]);
    expect(state.reservations ?? []).toEqual([]);
  });

  it("settles a playlist that saved nothing new without a history entry", async () => {
    finished(root, {
      runId: "run-1",
      outcome: { ok: true, value: { filePath: "", files: [], total: 3, alreadySaved: 3 } },
      savedCount: 0,
      finishedAt: Date.now(),
      list: true,
    });
    const [settled] = await settleFinishedJobs(env);
    expect(settled.outcome.status).toBe("done");
    expect(settled.outcome.list?.items).toBe(0);
    expect(await loadHistory()).toEqual([]);
    expect(readJob(path.join(root, "run-1"))?.settled).toBe(true);
  });

  it.skipIf(process.platform === "win32")("settles the other jobs when one folder cannot be read", async () => {
    const bad = finished(root, guestJob("run-bad", { id: "res-bad", bucket: "guest", count: 1 }));
    finished(root, guestJob("run-good", { id: "res-good", bucket: "guest", count: 1 }));
    fs.chmodSync(bad, 0o000);
    try {
      const settled = await settleFinishedJobs(env);
      expect(settled.map((s) => s.runId)).toEqual(["run-good"]);
    } finally {
      fs.chmodSync(bad, 0o700);
    }
    expect(await settleFinishedJobs(env)).toHaveLength(1);
  });

  it("settles the other jobs when one job's settling throws, and that one again later", async () => {
    finished(root, guestJob("run-a", { id: "res-a", bucket: "guest", count: 1 }));
    finished(root, guestJob("run-b", { id: "res-b", bucket: "guest", count: 1 }));
    const setItem = LocalStorage.setItem.bind(LocalStorage);
    let refused = false;
    vi.spyOn(LocalStorage, "setItem").mockImplementation(async (key: string, value: string) => {
      // The first job to reach the hourly count has its write refused.
      if (key === RATE_LIMIT_STORAGE_KEY && !refused) {
        refused = true;
        throw new Error("storage refused the write");
      }
      return setItem(key, value);
    });
    const first = await settleFinishedJobs(env);
    expect(first).toHaveLength(1);
    vi.restoreAllMocks();
    const unsettled = ["run-a", "run-b"].filter((id) => !readJob(path.join(root, id))?.settled);
    expect(unsettled).toHaveLength(1);
    expect(await settleFinishedJobs(env)).toEqual([]);
    const later = await settleFinishedJobs(env, Date.now() + CLAIM_STALE_MS + 1000);
    expect(later.map((s) => s.runId)).toEqual(unsettled);
    expect((await readRateState()).guest).toHaveLength(2);
    expect(await loadHistory()).toHaveLength(2);
  });

  it("counts a job toward the hour before its history entry is written", async () => {
    finished(root, guestJob("run-a", { id: "res-a", bucket: "guest", count: 1 }));
    const setItem = LocalStorage.setItem.bind(LocalStorage);
    // What the hour holds when the history entry is written: a command unloaded during that slow write must not
    // leave the download uncounted.
    let countedFirst: number | undefined;
    vi.spyOn(LocalStorage, "setItem").mockImplementation(async (key: string, value: string) => {
      if (key === "download-history-v1" && countedFirst === undefined) {
        countedFirst = (await readRateState()).guest.length;
      }
      return setItem(key, value);
    });
    expect((await settleFinishedJobs(env)).map((s) => s.runId)).toEqual(["run-a"]);
    expect(countedFirst).toBe(1);
    expect(await loadHistory()).toHaveLength(1);
  });

  it("leaves the cooldown where the first settle put it when a job is settled twice", async () => {
    const finishedAt = Date.now() - 60_000;
    const dir = finished(root, {
      runId: "run-1",
      outcome: failed("ERROR: Sign in to confirm you’re not a bot"),
      savedCount: 0,
      finishedAt,
      youtube: { session: "guest" },
    });
    await settleFinishedJobs(env);
    const first = await readRateState();
    expect(first.cooldownUntil?.guest).toBe(finishedAt + YOUTUBE_COOLDOWN_MS.guest);
    const job = readJob(dir);
    expect(job?.result).toBeDefined();
    if (!job?.result) return;
    await settleClaimed(job, job.result);
    expect((await readRateState()).cooldownUntil).toEqual(first.cooldownUntil);
    expect(await loadHistory()).toHaveLength(1);
  });

  it("settles again a claim its command never finished", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: Date.now(),
    });
    claimResult(dir);
    expect(await settleFinishedJobs(env)).toEqual([]);
    expect(await settleFinishedJobs(env, Date.now() + CLAIM_STALE_MS + 1000)).toHaveLength(1);
  });

  it("deletes a settled folder after three days", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: Date.now(),
    });
    await settleFinishedJobs(env);
    await settleFinishedJobs(env, Date.now() + KEEP_SETTLED_MS + 1000);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("deletes a folder without a readable order after three days", async () => {
    const dir = createJobDir(root, "broken");
    fs.writeFileSync(path.join(dir, JOB_FILE), "{not json");
    await settleFinishedJobs(env);
    expect(fs.existsSync(dir)).toBe(true);
    await settleFinishedJobs(env, Date.now() + KEEP_SETTLED_MS + 1000);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("deletes a folder whose claimed result cannot be read after three days", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: Date.now(),
    });
    claimResult(dir);
    fs.writeFileSync(path.join(dir, CLAIMED_FILE), "{not json");
    expect(await settleFinishedJobs(env, Date.now() + CLAIM_STALE_MS + 1000)).toEqual([]);
    expect(fs.existsSync(dir)).toBe(true);
    expect(await settleFinishedJobs(env, Date.now() + KEEP_SETTLED_MS + 1000)).toEqual([]);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("deletes a folder whose unclaimed result cannot be read after three days", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: Date.now(),
    });
    fs.writeFileSync(path.join(dir, RESULT_FILE), "{not json");
    expect(await settleFinishedJobs(env)).toEqual([]);
    expect(fs.existsSync(dir)).toBe(true);
    expect(await settleFinishedJobs(env, Date.now() + KEEP_SETTLED_MS + 1000)).toEqual([]);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("settles a finished job someone is only viewing", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: Date.now(),
    });
    touch(path.join(dir, VIEW_FILE));
    expect((await settleFinishedJobs(env)).map((s) => s.runId)).toEqual(["run-1"]);
  });

  it("renews a running job's reservation only while the owner would still hold it", async () => {
    const now = Date.now();
    /** A job whose worker is alive (fresh heartbeat), started `age` ago. */
    const running = (runId: string, reservation: JobReservation, age: number) => {
      const dir = finished(root, { ...guestJob(runId, reservation), finishedAt: now });
      fs.rmSync(path.join(dir, RESULT_FILE));
      const spec = JSON.parse(fs.readFileSync(path.join(dir, JOB_FILE), "utf8")) as VideoJobSpec;
      writeJsonAtomic(path.join(dir, JOB_FILE), { ...spec, createdAt: now - age });
    };
    await seedReservation({ id: "res-young", bucket: "guest", count: 1 });
    await seedReservation({ id: "res-old", bucket: "guest", count: 1 });
    const before = new Map((await readRateState()).reservations?.map((r) => [r.id, r.expiresAt]));
    running("run-young", { id: "res-young", bucket: "guest", count: 1 }, 60_000);
    running("run-old", { id: "res-old", bucket: "guest", count: 1 }, RESERVATION_MAX_HOLD_MS + 60_000);
    expect(await settleFinishedJobs(env, now + 1000)).toEqual([]);
    const after = new Map((await readRateState()).reservations?.map((r) => [r.id, r.expiresAt]));
    expect(after.get("res-young")).not.toBe(before.get("res-young"));
    expect(after.get("res-old")).toBe(before.get("res-old"));
  });

  it("renews a waiting job's reservation, leaves a paused one's, and reconciles neither", async () => {
    const now = Date.now();
    /** A job with a long dead worker from an earlier run and the given marker. */
    const marked = (runId: string, reservation: JobReservation, marker: "queued" | "paused") => {
      const dir = finished(root, { ...guestJob(runId, reservation), finishedAt: now - 60_000 });
      fs.rmSync(path.join(dir, RESULT_FILE));
      writeJsonAtomic(
        path.join(dir, marker),
        marker === "paused" ? { schema: 1, at: now, reason: "user" } : { schema: 1, at: now },
      );
      return dir;
    };
    await seedReservation({ id: "res-waiting", bucket: "guest", count: 1 });
    await seedReservation({ id: "res-paused", bucket: "guest", count: 1 });
    const before = new Map((await readRateState()).reservations?.map((r) => [r.id, r.expiresAt]));
    const waiting = marked("run-waiting", { id: "res-waiting", bucket: "guest", count: 1 }, "queued");
    const paused = marked("run-paused", { id: "res-paused", bucket: "guest", count: 1 }, "paused");
    expect(await settleFinishedJobs(env, now + 1000)).toEqual([]);
    const after = new Map((await readRateState()).reservations?.map((r) => [r.id, r.expiresAt]));
    expect(after.get("res-waiting")).not.toBe(before.get("res-waiting"));
    expect(after.get("res-paused")).toBe(before.get("res-paused"));
    expect(readJob(waiting)!.result).toBeUndefined();
    expect(readJob(paused)!.result).toBeUndefined();
  });
});

type OtherKind = Exclude<JobSpec, VideoJobSpec>;
type OtherPart =
  | Omit<Extract<OtherKind, { kind: "gallery" }>, "schema" | "runId" | "key" | "createdAt" | "init" | "notify">
  | Omit<Extract<OtherKind, { kind: "website" }>, "schema" | "runId" | "key" | "createdAt" | "init" | "notify">
  | Omit<Extract<OtherKind, { kind: "thumbnail" }>, "schema" | "runId" | "key" | "createdAt" | "init" | "notify">
  | Omit<Extract<OtherKind, { kind: "transcript" }>, "schema" | "runId" | "key" | "createdAt" | "init" | "notify">;

/** A job folder of another kind: its order and, unless `outcome` is left out, the result its worker wrote. */
function other(
  base: string,
  part: OtherPart,
  o: { runId: string; outcome?: Outcome; savedCount: number; finishedAt: number; items?: number; untitled?: boolean },
): string {
  const folder = "/out";
  const createdAt = o.finishedAt - 60_000;
  const init = { kind: part.kind, url: "https://example.com/page", folder, ...(o.untitled ? {} : { title: "Page" }) };
  const spec = { schema: 1, runId: o.runId, key: `key-${o.runId}`, createdAt, init, notify: false, ...part } as JobSpec;
  const session = new DownloadSession(init, createdAt);
  // The count a gallery's runner kept on the session as its files landed.
  if (o.items !== undefined) session.count(o.items);
  const snapshot = session.getSnapshot();
  const dir = createJobDir(base, o.runId);
  writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  writeJsonAtomic(path.join(dir, STATE_FILE), {
    schema: 1,
    runId: o.runId,
    worker: { pid: 999_999, startedAt: "" },
    heartbeatAt: o.finishedAt,
    snapshot,
    savedCount: o.savedCount,
    children: [],
    cleanup: EMPTY_CLEANUP,
  });
  if (o.outcome) {
    const result: JobResult = {
      schema: 1,
      runId: o.runId,
      finishedAt: o.finishedAt,
      savedCount: o.savedCount,
      outcome: o.outcome,
      snapshot,
    };
    writeJsonAtomic(path.join(dir, RESULT_FILE), result);
  }
  return dir;
}

const galleryPart: OtherPart = {
  kind: "gallery",
  binaryPath: "/bin/false",
  options: { url: "https://example.com/page", destination: "/out" },
  titles: { done: "Downloaded", failed: "Download Failed" },
  loginHint: "Set Cookies from Browser in preferences to use your browser's session.",
};

describe("settling the other kinds", () => {
  it("records a gallery nobody watched under its job's title", async () => {
    const runId = "run-gallery";
    other(root, galleryPart, {
      runId,
      outcome: { ok: true, value: { files: 3 } },
      savedCount: 3,
      finishedAt: Date.now(),
      items: 3,
    });
    const [settled] = await settleFinishedJobs(env);
    expect(settled.outcome).toMatchObject({ status: "done", title: "Downloaded", message: "3 files" });
    const history = await loadHistory();
    expect(history[0]).toMatchObject({ id: runId, kind: "gallery", status: "done", items: 3 });
  });
  it("records a saved page with its file", async () => {
    const runId = "run-page";
    const note = "/out/Page.md";
    other(
      root,
      {
        kind: "website",
        url: "https://example.com/page",
        folder: "/out",
        save: { mode: "markdown", localImages: false },
        titles: { done: "Webpage Saved", failed: "Save Failed" },
      },
      { runId, outcome: { ok: true, value: { filePath: note } }, savedCount: 1, finishedAt: Date.now() },
    );
    await settleFinishedJobs(env);
    const history = await loadHistory();
    expect(history[0]).toMatchObject({ id: runId, kind: "website", status: "done", filePath: note });
  });
  it("keeps a saved page's title when its claim is settled again", async () => {
    // The save-webpage tool records the page's title, and a tool that died before its settled mark leaves the claim
    // to be settled again: the entry that replaces the tool's must keep the title, which only the value carries.
    const runId = "run-titled";
    const dir = other(
      root,
      {
        kind: "website",
        url: "https://example.com/page",
        folder: "/out",
        save: { mode: "markdown", localImages: false },
        titles: { done: "Saved", failed: "Save Failed" },
      },
      {
        runId,
        outcome: { ok: true, value: { filePath: "/out/Note.md", title: "Note" } },
        savedCount: 1,
        finishedAt: Date.now(),
        untitled: true,
      },
    );
    const claimed = claimResult(dir);
    expect(claimed).toBeDefined();
    await settleClaimed(readJob(dir)!, claimed!);
    const history = await loadHistory();
    expect(history[0]).toMatchObject({ id: runId, kind: "website", status: "done", title: "Note" });
  });
  it("never asks the YouTube limits about a job that is not a video", async () => {
    // A failure worded like a YouTube block, from a gallery of a YouTube link: still not the video limits' business.
    await seedReservation({ id: "res-1", bucket: "guest", count: 1 });
    const before = await readRateState();
    other(
      root,
      { ...galleryPart, options: { url: "https://www.youtube.com/watch?v=abc123", destination: "/out" } } as OtherPart,
      {
        runId: "run-gallery",
        outcome: failed("ERROR: Sign in to confirm you’re not a bot"),
        savedCount: 0,
        finishedAt: Date.now(),
      },
    );
    const [settled] = await settleFinishedJobs(env);
    expect(settled.outcome.title).toBe("Download Failed");
    const after = await readRateState();
    expect(after.cooldownUntil).toBeUndefined();
    expect(after.guest).toEqual([]);
    expect(after.reservations).toEqual(before.reservations);
  });
  it("settles a dead transcript job as interrupted", async () => {
    other(
      root,
      {
        kind: "transcript",
        url: "https://example.com/page",
        folder: "/out",
        language: "en",
        tools: {
          ytdlPath: "/bin/false",
          ffmpegPath: "/bin/false",
          denoPath: "/bin/false",
          forceIpv4: false,
          idleMs: 1000,
        },
      },
      // No result, and a heartbeat long stale from a worker that is gone.
      { runId: "run-transcript", savedCount: 0, finishedAt: Date.now() - 60 * 60_000 },
    );
    const [settled] = await settleFinishedJobs(env);
    expect(settled.outcome).toMatchObject({ status: "failed", title: "Download Interrupted" });
  });
});

describe("readJob", () => {
  it("prefers the claimed result when both result files exist", () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: 1000,
    });
    const claimed = JSON.parse(fs.readFileSync(path.join(dir, RESULT_FILE), "utf8")) as JobResult;
    writeJsonAtomic(path.join(dir, CLAIMED_FILE), { ...claimed, finishedAt: 2000 });
    expect(readJob(dir)?.result?.finishedAt).toBe(2000);
  });
});

describe("settledOutcome", () => {
  it("tells a watcher that a job another command settled failed", async () => {
    const finishedAt = Date.now() - 1000;
    const dir = finished(root, { runId: "run-1", outcome: interrupted(), savedCount: 0, finishedAt });
    await settleFinishedJobs(env);
    expect(settledOutcome(dir)).toEqual({
      outcome: { status: "failed", title: "Download Interrupted", message: INTERRUPTED_MESSAGE },
      finishedAt,
    });
  });
  it("names the file of a job another command settled as done", async () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: 1000,
    });
    claimResult(dir);
    expect(settledOutcome(dir)?.outcome).toEqual({
      status: "done",
      title: "Downloaded",
      message: "Clip (a).mp4",
      filePath: "/out/Clip (a).mp4",
    });
  });
  it("is undefined when the result cannot be read", () => {
    const dir = finished(root, {
      runId: "run-1",
      outcome: okFile("/out/Clip (a).mp4"),
      savedCount: 1,
      finishedAt: 1000,
    });
    claimResult(dir);
    fs.writeFileSync(path.join(dir, CLAIMED_FILE), "{not json");
    expect(settledOutcome(dir)).toBeUndefined();
  });
});
