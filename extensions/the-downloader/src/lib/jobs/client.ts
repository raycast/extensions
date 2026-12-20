import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DownloadSession, DownloadSnapshot } from "../download-session.js";
import { GalleryDownloadError } from "../gallerydl.js";
import { AbortError } from "../run.js";
import { LiveStreamError, VideoDownloadResult, cleanUpRun } from "../ytdlp.js";
import { WATCH_FRESH_MS } from "../../worker/run-job.js";
import {
  CLAIMED_FILE,
  JOB_FILE,
  JOB_KINDS,
  JobError,
  JobResult,
  JobSpec,
  JobState,
  JobValues,
  RESULT_FILE,
  SETTLED_FILE,
  STATE_FILE,
  STOP_FILE,
  VIEW_FILE,
  WATCH_FILE,
  createJobDir,
  jobKey,
  listJobDirs,
  publishJsonExclusive,
  readJson,
  touch,
  writeJsonAtomic,
} from "./files.js";
import { isSameProcess, killIdentified } from "./process.js";

// The command's side of a background download: it starts a job, watches its folder, stops it and settles a job whose
// worker died. It takes its paths from a JobEnv instead of reading Raycast's environment, so it runs anywhere. This is
// the only code that ever signals a worker, and only through `killIdentified`.

export type JobEnv = { jobsRoot: string; workerPath: string; execPath?: string };

export const HEARTBEAT_STALE_MS = 10_000;
export const UNKNOWN_DEAD_AFTER_MS = 10 * 60_000;
export const POLL_MS = 250;
export const STOP_GRACE_MS = 15_000;
export const INTERRUPTED_MESSAGE = "The download stopped before it finished. Start it again.";

/** A job without a state file is still starting for this long; after that its worker never came up. */
const START_GRACE_MS = 10_000;
/** How often a watcher re-reads a job that says it is finished but whose result cannot be read. */
const UNREADABLE_RESULT_POLLS = 10;

export type Job = {
  dir: string;
  spec: JobSpec;
  state?: JobState;
  result?: JobResult;
  claimed: boolean;
  settled: boolean;
};
export type Liveness = "running" | "finished" | "dead";
// Distributive, so each kind keeps its own fields: a plain Omit of the union would keep only the shared ones.
type WithoutStamp<T> = T extends JobSpec ? Omit<T, "schema" | "runId" | "key" | "createdAt"> : never;
export type NewJob = WithoutStamp<JobSpec>;
export type NewJobOf<K extends JobSpec["kind"]> = Extract<NewJob, { kind: K }>;

export class AlreadyRunningError extends Error {
  constructor(
    public readonly runId: string,
    public readonly dir: string,
  ) {
    super("This download is already running.");
    this.name = "AlreadyRunningError";
  }
}

/**
 * Another command settled this job first; the caller must not record or count it. `dir` lets the caller read how the
 * job ended (see `settledOutcome`).
 */
export class SettledElsewhereError extends Error {
  constructor(
    public readonly runId: string,
    public readonly dir: string,
  ) {
    super("Another command already finished this download.");
    this.name = "SettledElsewhereError";
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });

function readResult(dir: string): JobResult | undefined {
  // Both exist for a moment while a claim is made; the claimed one is the result that was reported.
  return readJson<JobResult>(path.join(dir, CLAIMED_FILE)) ?? readJson<JobResult>(path.join(dir, RESULT_FILE));
}

function hasResultFile(dir: string): boolean {
  return fs.existsSync(path.join(dir, RESULT_FILE)) || fs.existsSync(path.join(dir, CLAIMED_FILE));
}

/** undefined without a readable job.json. */
export function readJob(dir: string): Job | undefined {
  try {
    const spec = readJson<JobSpec>(path.join(dir, JOB_FILE));
    // The election in startJob compares these, so a job without them is not one this code can reason about.
    if (!spec || typeof spec.runId !== "string" || typeof spec.key !== "string" || typeof spec.createdAt !== "number") {
      return undefined;
    }
    // A kind this code does not know (written by a later version) is not guessed at.
    if (!(JOB_KINDS as readonly string[]).includes(spec.kind)) return undefined;
    return {
      dir,
      spec,
      state: readJson<JobState>(path.join(dir, STATE_FILE)),
      result: readResult(dir),
      claimed: fs.existsSync(path.join(dir, CLAIMED_FILE)),
      settled: fs.existsSync(path.join(dir, SETTLED_FILE)),
    };
  } catch {
    return undefined;
  }
}

export function listJobs(root: string): Job[] {
  const jobs: Job[] = [];
  for (const dir of listJobDirs(root)) {
    const job = readJob(dir);
    if (job) jobs.push(job);
  }
  return jobs;
}

/**
 * finished: a result (claimed or not) exists. running: heartbeat younger than HEARTBEAT_STALE_MS, or the worker's
 * identity is "same", or it is "unknown" and the heartbeat is younger than UNKNOWN_DEAD_AFTER_MS. dead: otherwise
 * (also: no state.json 10 s after createdAt).
 */
export async function jobLiveness(job: Job, now: number = Date.now()): Promise<Liveness> {
  if (job.result || job.claimed || hasResultFile(job.dir)) return "finished";
  const state = job.state;
  if (!state) return now - job.spec.createdAt < START_GRACE_MS ? "running" : "dead";
  const age = now - state.heartbeatAt;
  if (age < HEARTBEAT_STALE_MS) return "running";
  // A Mac that slept stops every heartbeat; only the process itself can tell a sleeping worker from a dead one.
  const identity = await isSameProcess(state.worker);
  if (identity === "same") return "running";
  if (identity === "unknown" && age < UNKNOWN_DEAD_AFTER_MS) return "running";
  return "dead";
}

function ranksBefore(a: JobSpec, b: JobSpec): boolean {
  return a.createdAt !== b.createdAt ? a.createdAt < b.createdAt : a.runId < b.runId;
}

/** The running job with this key that comes first, counting `mine` as running. */
async function firstRunning(root: string, mine: JobSpec): Promise<Job | undefined> {
  let first: Job | undefined;
  for (const job of listJobs(root)) {
    if (job.spec.key !== mine.key || job.spec.runId === mine.runId) continue;
    if (first ? !ranksBefore(job.spec, first.spec) : !ranksBefore(job.spec, mine)) continue;
    // Only a running job blocks: one that finished, even if nobody has settled it yet, does not.
    if ((await jobLiveness(job)) === "running") first = job;
  }
  return first;
}

// Two starts from this process (a double Enter) get distinct times, so the election below always has a clear order
// between them.
let lastCreatedAt = 0;

function removeDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* a folder left behind reads as a dead job and is settled like one */
  }
}

/** Throws AlreadyRunningError when a running job has the same key (kind, url, folder, format). */
export async function startJob(env: JobEnv, job: NewJob): Promise<{ runId: string; dir: string }> {
  const runId = randomUUID();
  const createdAt = Math.max(Date.now(), lastCreatedAt + 1);
  lastCreatedAt = createdAt;
  const key = jobKey({ kind: job.init.kind, url: job.init.url, folder: job.init.folder, format: job.init.format });
  const spec: JobSpec = { ...job, schema: 1, runId, key, createdAt };

  // Claim a place first and look for rivals after. Checking first and creating after would let two starts (a double
  // Enter, two commands) both see nothing and both start, because the check waits on other processes.
  const dir = createJobDir(env.jobsRoot, runId);
  try {
    writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  } catch (error) {
    removeDir(dir);
    throw error;
  }

  // Every start runs the same election, so all of them agree on one winner: the running job that was created first.
  // The second look catches a rival whose folder appeared while the first look waited on a process lookup.
  for (let look = 0; look < 2; look++) {
    let winner: Job | undefined;
    try {
      winner = await firstRunning(env.jobsRoot, spec);
    } catch (error) {
      removeDir(dir);
      throw error;
    }
    if (winner) {
      removeDir(dir);
      throw new AlreadyRunningError(winner.spec.runId, winner.dir);
    }
  }

  // A dead job of the same download can leave its tool running, writing into the very `.part` files the new tool would
  // use; settling it later would then delete the new run's files. So it is settled now, before a new tool exists.
  // All of them at once: each can take seconds, and this job has no state file yet, so a long wait here would let
  // another command judge it dead before its worker exists. Its createdAt stays as it is, since the election ranks by it.
  const others = listJobs(env.jobsRoot).filter((other) => other.spec.key === key && other.spec.runId !== runId);
  const reconciled = await Promise.allSettled(
    others.map(async (other) => {
      if ((await jobLiveness(other)) === "dead") await reconcileDeadJob(other);
    }),
  );
  const failed = reconciled.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) {
    removeDir(dir);
    throw failed.reason;
  }

  try {
    const child = spawn(env.execPath ?? process.execPath, [env.workerPath, dir], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    child.unref();
  } catch (error) {
    // No worker exists, so nothing can be writing to the folder.
    removeDir(dir);
    throw new Error("The download could not be started.", { cause: error });
  }
  return { runId, dir };
}

export function requestStop(dir: string): void {
  // The worker treats any stop file as cancel; the word is there for later stop modes.
  fs.writeFileSync(path.join(dir, STOP_FILE), "cancel", { mode: 0o600 });
}

function requireJob(dir: string): Job {
  const job = readJob(dir);
  if (!job) throw new Error(`No readable ${JOB_FILE} in ${dir}`);
  return job;
}

/**
 * Wait until the job has a result, reconciling it if its worker died. `onTick` runs before each check; a job that
 * reads as finished but whose result cannot be read is given a few polls and then reported.
 */
async function waitForResult(
  dir: string,
  o: { pollMs: number; signal?: AbortSignal; onJob?: (job: Job) => void },
): Promise<JobResult> {
  let unreadable = 0;
  for (;;) {
    if (o.signal?.aborted) throw new AbortError();
    const job = requireJob(dir);
    o.onJob?.(job);
    if (job.result) return job.result;
    const liveness = await jobLiveness(job);
    // An aborted watcher does nothing more, settling a dead job included.
    if (o.signal?.aborted) throw new AbortError();
    if (liveness === "dead") return reconcileDeadJob(job);
    if (liveness === "finished" && ++unreadable >= UNREADABLE_RESULT_POLLS) {
      throw new Error(`The result in ${dir} cannot be read`);
    }
    if (o.signal?.aborted) throw new AbortError();
    await sleep(o.pollMs, o.signal);
  }
}

/**
 * requestStop, then wait for the result. A worker that has not answered after `graceMs` is ended (identity proven) and
 * the job reconciled. This is the only place a worker is signalled.
 */
export async function stopJob(dir: string, o?: { graceMs?: number }): Promise<JobResult> {
  requestStop(dir);
  const deadline = Date.now() + (o?.graceMs ?? STOP_GRACE_MS);
  for (;;) {
    const job = requireJob(dir);
    if (job.result) return job.result;
    const left = deadline - Date.now();
    if (left <= 0) break;
    await sleep(Math.min(POLL_MS, left));
  }
  // The worker did not answer (frozen, or stopped by a debugger). End it, but only when the pid is still proven to be
  // that worker, and settle the job only once it reads as dead: a worker that may still be alive could yet write its own
  // result, and its tool could still be writing the files a cleanup would remove.
  const state = requireJob(dir).state;
  if (state) await killIdentified(state.worker);
  return waitForResult(dir, { pollMs: POLL_MS });
}

/** The result on disk, or undefined. A result file that exists but cannot be read is an error. */
function existingResult(dir: string): JobResult | undefined {
  const result = readResult(dir);
  if (result) return result;
  if (hasResultFile(dir)) throw new Error(`The result in ${dir} cannot be read`);
  return undefined;
}

/**
 * A dead job gets a result: its recorded children are stopped (identity proven), its files cleaned up, and an
 * InterruptedError written. Returns the result now on disk.
 */
export async function reconcileDeadJob(job: Job): Promise<JobResult> {
  const { dir, spec } = job;
  // A finished job is never cleaned up: the recorded lists can name files the user wants.
  const before = existingResult(dir);
  if (before) return before;
  // A worker misjudged as dead (asleep through its start, or unknown for a long time) sees this within a second and
  // stops its tool instead of running on after the job was declared over.
  requestStop(dir);

  const state = readJson<JobState>(path.join(dir, STATE_FILE)) ?? job.state;
  if (state) {
    // The tool outlives its worker; it would keep writing into the files the cleanup removes.
    await Promise.all(state.children.map((child) => killIdentified(child)));
    // Stopping the children takes seconds; another command may have settled the job meanwhile.
    const meanwhile = existingResult(dir);
    if (meanwhile) return meanwhile;
    try {
      cleanUpRun(state.cleanup);
    } catch {
      /* what could not be removed stays; the result matters more */
    }
  }

  // Exclusive: two commands may settle the same dead job at once, and the second must not write over the first.
  publishJsonExclusive(path.join(dir, RESULT_FILE), {
    schema: 1,
    runId: spec.runId,
    // When the worker was last known to be alive, not when somebody noticed it was gone.
    finishedAt: state?.heartbeatAt ?? spec.createdAt,
    savedCount: state?.savedCount ?? 0,
    outcome: { ok: false, error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE } },
    snapshot: state?.snapshot ?? new DownloadSession(spec.init, spec.createdAt).getSnapshot(),
  });
  const result = readResult(dir);
  if (!result) throw new Error(`The result in ${dir} cannot be read`);
  return result;
}

/**
 * Resolves with the result once there is one. `owner` keeps the watching file fresh; `viewer` keeps the viewing file
 * fresh, which only spares the notification (settling looks at the watching file alone). Aborting `signal` rejects with
 * AbortError without stopping the job.
 */
export async function watchJob(
  dir: string,
  o: {
    onSnapshot?: (s: DownloadSnapshot) => void;
    signal?: AbortSignal;
    owner?: boolean;
    viewer?: boolean;
    pollMs?: number;
  },
): Promise<JobResult> {
  if (o.signal?.aborted) throw new AbortError();
  let refresh: ReturnType<typeof setInterval> | undefined;
  const markWatched = () => {
    try {
      if (o.owner) touch(path.join(dir, WATCH_FILE));
      if (o.viewer) touch(path.join(dir, VIEW_FILE));
    } catch {
      /* the worker then posts its own notification, which is the safe side */
    }
  };
  if (o.owner || o.viewer) {
    markWatched();
    // Half the freshness window, so the worker never sees the file older than WATCH_FRESH_MS.
    refresh = setInterval(markWatched, WATCH_FRESH_MS / 2);
  }
  const onAbort = () => {
    if (refresh) clearInterval(refresh);
    refresh = undefined;
  };
  o.signal?.addEventListener("abort", onAbort, { once: true });
  let last: string | undefined;
  try {
    return await waitForResult(dir, {
      pollMs: o.pollMs ?? POLL_MS,
      signal: o.signal,
      onJob: (job) => {
        if (!job.state || !o.onSnapshot) return;
        const text = JSON.stringify(job.state.snapshot);
        if (text === last) return;
        last = text;
        o.onSnapshot(job.state.snapshot);
      },
    });
  } finally {
    o.signal?.removeEventListener("abort", onAbort);
    if (refresh) clearInterval(refresh);
  }
}

/**
 * result.json → result.claimed.json. Undefined when someone else claimed it. Also undefined when this call did claim
 * it but the claimed file cannot be read back (another schema): the result then stays claimed and unread, and
 * runVideoJob reports it as settled elsewhere.
 */
export function claimResult(dir: string): JobResult | undefined {
  const from = path.join(dir, RESULT_FILE);
  const to = path.join(dir, CLAIMED_FILE);
  if (fs.existsSync(to)) return undefined;
  const now = new Date();
  try {
    // The link shares the file's times: without this the claim would carry the result's old time until the touch below,
    // and another command could take a claim made a moment ago for one left long ago.
    fs.utimesSync(from, now, now);
  } catch (error) {
    // Gone: someone else claimed it.
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
  }
  try {
    // A rename would replace a claimed result another command already holds; a hard link refuses an existing name, so
    // exactly one claimer gets it.
    fs.linkSync(from, to);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" || code === "EEXIST") return undefined;
    // A volume without hard links: fall back to a rename, which still leaves one of two claimers without the file.
    if (fs.existsSync(to)) return undefined;
    try {
      fs.renameSync(from, to);
    } catch {
      return undefined;
    }
  }
  try {
    fs.rmSync(from, { force: true });
  } catch {
    /* result.claimed.json exists, which is what readers check first */
  }
  // How long ago it was claimed is read from this file's age; set again, for a volume where the rename above was used.
  try {
    fs.utimesSync(to, now, now);
  } catch {
    /* the claim itself holds */
  }
  return readJson<JobResult>(to);
}

export function markSettled(dir: string): void {
  touch(path.join(dir, SETTLED_FILE));
}

function rebuildError(error: JobError): Error {
  switch (error.name) {
    case "AbortError":
      return new AbortError();
    case "LiveStreamError":
      return new LiveStreamError();
    case "InterruptedError":
      return Object.assign(new Error(INTERRUPTED_MESSAGE), { name: "InterruptedError" });
    case "GalleryDownloadError":
      return new GalleryDownloadError(error.message, error.files ?? 0);
    case "NoTranscriptError":
      // Not the class itself: it carries the video's metadata, which a job's result does not.
      return Object.assign(new Error(error.message), { name: "NoTranscriptError", reason: error.reason });
    default:
      return new Error(error.message);
  }
}

/**
 * Start, watch as owner, claim. Resolves with what the job's runner returned; rejects with AbortError, LiveStreamError,
 * GalleryDownloadError (with `files`), an Error named "NoTranscriptError" (with `reason`) or "InterruptedError", or Error.
 * Every rejection after the start carries `runId`, `dir` and `savedCount`. `stopSignal` stops the job.
 */
export async function runBackgroundJob<K extends keyof JobValues>(
  env: JobEnv,
  job: NewJobOf<K>,
  o: { onSnapshot?: (s: DownloadSnapshot) => void; stopSignal?: AbortSignal },
): Promise<{ value: JobValues[K]; savedCount: number; runId: string; dir: string }> {
  if (o.stopSignal?.aborted) throw new AbortError();
  const { runId, dir } = await startJob(env, job);
  // stopJob, not only the stop file: a frozen worker would otherwise keep this command waiting for good.
  const onStop = () => {
    stopJob(dir).catch(() => undefined);
  };
  o.stopSignal?.addEventListener("abort", onStop, { once: true });
  if (o.stopSignal?.aborted) onStop();
  try {
    await watchJob(dir, { onSnapshot: o.onSnapshot, owner: true });
  } catch (error) {
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), { runId, dir, savedCount: 0 });
  } finally {
    o.stopSignal?.removeEventListener("abort", onStop);
  }
  const result = claimResult(dir);
  if (!result) throw Object.assign(new SettledElsewhereError(runId, dir), { savedCount: 0 });
  const { savedCount, outcome } = result;
  if (!outcome.ok) throw Object.assign(rebuildError(outcome.error), { runId, dir, savedCount });
  // The worker runs the runner the order's kind names and writes what it returned, so a job of kind K holds a K's value.
  return { value: outcome.value as JobValues[K], savedCount, runId, dir };
}

/**
 * The job a `runBackgroundJob` rejection names, from the `runId` and `dir` it attaches. A rejection before the start
 * (a stop already asked for, a job folder that could not be made) carries none: there is no job to settle.
 */
export function jobOf(error: unknown): { runId: string; dir: string } | undefined {
  const { runId, dir } = (error ?? {}) as { runId?: string; dir?: string };
  return runId && dir ? { runId, dir } : undefined;
}

/**
 * runBackgroundJob for a video. Same contract as runVideoDownload: resolves with its result, rejects with AbortError,
 * LiveStreamError or Error.
 */
export async function runVideoJob(
  env: JobEnv,
  job: NewJobOf<"video">,
  o: { onSnapshot?: (s: DownloadSnapshot) => void; stopSignal?: AbortSignal },
): Promise<{ result: VideoDownloadResult; savedCount: number; runId: string; dir: string }> {
  const { value, ...rest } = await runBackgroundJob(env, job, o);
  return { result: value, ...rest };
}
