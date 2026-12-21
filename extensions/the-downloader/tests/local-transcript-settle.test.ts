// tests/local-transcript-settle.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorage } from "@raycast/api";
import { DownloadSession } from "../src/lib/download-session";
import { EMPTY_CLEANUP } from "../src/lib/ytdlp";
import { YOUTUBE_COOLDOWN_MS } from "../src/lib/limit-constants";
import { RATE_LIMIT_STORAGE_KEY } from "../src/lib/rate-limit";
import { SITE_BLOCK_MESSAGE } from "../src/lib/site-block";
import {
  JOB_FILE,
  JobReservation,
  JobResult,
  RESULT_FILE,
  STATE_FILE,
  TranscriptJobSpec,
  createJobDir,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { JobEnv } from "../src/lib/jobs/client";
import { settleFinishedJobs } from "../src/lib/jobs/settle";

let root = "";
let env: JobEnv;

beforeEach(async () => {
  await LocalStorage.clear();
  root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "local-settle-")), "jobs");
  fs.mkdirSync(root, { recursive: true });
  env = { jobsRoot: root, workerPath: path.join(root, "unused-worker.cjs") };
});

type RateState = { guest: number[]; reservations?: { id: string }[]; cooldownUntil?: { guest?: number } };
const rateState = async (): Promise<RateState> => {
  const raw = await LocalStorage.getItem<string>(RATE_LIMIT_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as RateState) : { guest: [] };
};
async function seed(r: JobReservation): Promise<void> {
  const state = await rateState();
  state.reservations = [{ ...r, expiresAt: Date.now() + 3_600_000 } as never];
  await LocalStorage.setItem(RATE_LIMIT_STORAGE_KEY, JSON.stringify(state));
}

const URL = "https://www.youtube.com/watch?v=abc123";
const reservation: JobReservation = { id: "res-1", bucket: "guest", count: 1 };

/** A finished transcript job written by hand, its worker gone. */
function finished(o: { outcome: JobResult["outcome"]; finishedAt: number; bytes?: number; local?: boolean }): string {
  const init = { kind: "transcript" as const, url: URL, folder: "/out", title: "Talk", format: "Plain text" };
  const spec: TranscriptJobSpec = {
    schema: 1,
    runId: "run-1",
    key: "k",
    createdAt: o.finishedAt - 60_000,
    init,
    notify: false,
    kind: "transcript",
    url: URL,
    folder: "/out",
    language: "en",
    tools: { ytdlPath: "y", ffmpegPath: "f", denoPath: "d", forceIpv4: false, idleMs: 1000 },
    ...(o.local === false ? {} : { local: { desertantPath: "/d", maxSeconds: 4 * 3600 }, reservation }),
    youtube: { session: "guest" },
  };
  const base = new DownloadSession(init, spec.createdAt).getSnapshot();
  const snapshot = o.bytes ? { ...base, downloadedBytes: o.bytes } : base;
  const dir = createJobDir(root, "run-1");
  writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  writeJsonAtomic(path.join(dir, STATE_FILE), {
    schema: 1,
    runId: "run-1",
    worker: { pid: 999_999, startedAt: "" },
    heartbeatAt: o.finishedAt,
    snapshot,
    savedCount: 0,
    children: [],
    cleanup: EMPTY_CLEANUP,
  });
  writeJsonAtomic(path.join(dir, RESULT_FILE), {
    schema: 1,
    runId: "run-1",
    finishedAt: o.finishedAt,
    savedCount: o.outcome.ok ? 1 : 0,
    outcome: o.outcome,
    snapshot,
  } satisfies JobResult);
  return dir;
}

describe("a transcript job's YouTube reservation, settled without its command", () => {
  const finishedAt = Date.parse("2026-12-21T10:00:00Z");
  const now = finishedAt + 60_000;

  it("counts the audio download of a transcript made on this Mac once, at its end", async () => {
    await seed(reservation);
    finished({ outcome: { ok: true, value: { filePath: "/out/Talk.txt", title: "Talk", local: true } }, finishedAt });
    await settleFinishedJobs(env, now);
    const state = await rateState();
    expect(state.guest).toEqual([finishedAt]);
    expect(state.reservations ?? []).toEqual([]);
    expect(await settleFinishedJobs(env, now)).toEqual([]);
    expect((await rateState()).guest).toEqual([finishedAt]);
  });

  it("gives the reservation back and counts nothing when the video had captions after all", async () => {
    await seed(reservation);
    finished({ outcome: { ok: true, value: { filePath: "/out/Talk.txt", title: "Talk" } }, finishedAt });
    await settleFinishedJobs(env, now);
    const state = await rateState();
    expect(state.guest).toEqual([]);
    expect(state.reservations ?? []).toEqual([]);
  });

  it("starts the cooldown when the site refused the audio, as an audio download's refusal does", async () => {
    await seed(reservation);
    finished({
      outcome: { ok: false, error: { name: "LocalTranscriptError", message: SITE_BLOCK_MESSAGE, step: "audio" } },
      finishedAt,
    });
    const [settled] = await settleFinishedJobs(env, now);
    expect(settled.outcome.title).toBe("YouTube Rate Limit");
    expect((await rateState()).cooldownUntil?.guest).toBe(finishedAt + YOUTUBE_COOLDOWN_MS.guest);
    expect((await rateState()).guest).toEqual([]);
  });

  it("starts no cooldown for a caption failure, as it never did", async () => {
    finished({
      outcome: {
        ok: false,
        error: {
          name: "NoTranscriptError",
          message: "YouTube is limiting caption downloads right now. Try again in a few minutes.",
          reason: "failed",
        },
      },
      finishedAt,
      local: false,
    });
    const [settled] = await settleFinishedJobs(env, now);
    expect(settled.outcome.title).toBe("Download Failed");
    expect((await rateState()).cooldownUntil?.guest).toBeUndefined();
  });

  it("counts a stopped one whose audio had begun to arrive", async () => {
    await seed(reservation);
    finished({ outcome: { ok: false, error: { name: "AbortError", message: "aborted" } }, finishedAt, bytes: 4096 });
    await settleFinishedJobs(env, now);
    expect((await rateState()).guest).toEqual([finishedAt]);
  });
});
