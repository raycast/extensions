import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DownloadSession, DownloadSnapshot, LivePhase, QueueSnapshot, StopMode } from "../download-session.js";
import { GalleryDownloadError } from "../gallerydl.js";
import { AbortError } from "../run.js";
import { FinishError, isFinishingTemp, removeRecordingTemps } from "../live-finish.js";
import { LiveStreamError, VideoDownloadResult, cleanUpRun } from "../ytdlp.js";
import { WATCH_FRESH_MS } from "../../worker/run-job.js";
import {
  CLAIMED_FILE,
  JOB_FILE,
  JOB_KINDS,
  JobError,
  MAX_RECOVERIES,
  JobResult,
  JobSpec,
  JobState,
  JobValues,
  MarkerFile,
  PAUSED_FILE,
  PausedMarker,
  QUEUED_FILE,
  QUEUE_FILE,
  QueueFile,
  RESULT_FILE,
  SETTLED_FILE,
  STARTED_FILE,
  STATE_FILE,
  STOP_FILE,
  VIEW_FILE,
  WATCH_FILE,
  ageMs,
  createJobDir,
  isLiveSpec,
  jobKey,
  latestRecovery,
  listJobDirs,
  publishJsonExclusive,
  readJson,
  recoveryFile,
  touch,
  writeJsonAtomic,
} from "./files.js";
import { isSameProcess, killIdentified } from "./process.js";

// The command's side of a background download: it starts a job, watches its folder, stops it and settles a job whose
// worker died. It takes its paths from a JobEnv instead of reading Raycast's environment, so it runs anywhere. This is
// the only code that ever signals a worker, and only through `killIdentified`.

/**
 * `maxAtOnce`: how many downloads run at once. A number is the cap and null is no cap, and either is written to the
 * jobs folder's queue.json for the pumps that have no preferences (a worker's); undefined uses queue.json as it is.
 */
export type JobEnv = { jobsRoot: string; workerPath: string; execPath?: string; maxAtOnce?: number | null };
/** What a pump needs: the jobs folder, and the cap as in JobEnv. */
export type QueueEnv = { jobsRoot: string; maxAtOnce?: number | null };

export const HEARTBEAT_STALE_MS = 10_000;
export const UNKNOWN_DEAD_AFTER_MS = 10 * 60_000;
export const POLL_MS = 250;
export const STOP_GRACE_MS = 15_000;
export const INTERRUPTED_MESSAGE = "The download stopped before it finished. Start it again.";

/** A job without a state file is still starting for this long; after that its worker never came up. */
const START_GRACE_MS = 10_000;
/** How often a watcher re-reads a job that says it is finished but whose result cannot be read. */
const UNREADABLE_RESULT_POLLS = 10;
/** How often a watcher of a waiting job moves the queue itself, in case the worker that would have was killed. */
const WAITING_PUMP_MS = 2000;

export type Job = {
  dir: string;
  spec: JobSpec;
  state?: JobState;
  result?: JobResult;
  claimed: boolean;
  settled: boolean;
  /** The paused marker, when the job is paused and the marker could be read. */
  paused?: PausedMarker;
};
/**
 * queued: waits for a slot (a `queued` marker and no `started`). paused: has a `paused` marker and waits for a resume.
 * Neither is ever dead: no worker is meant to be there.
 */
export type Liveness = "running" | "finished" | "dead" | "queued" | "paused";
// Distributive, so each kind keeps its own fields: a plain Omit of the union would keep only the shared ones.
type WithoutStamp<T> = T extends JobSpec ? Omit<T, "schema" | "runId" | "key" | "createdAt"> : never;
export type NewJob = WithoutStamp<JobSpec>;
export type NewJobOf<K extends JobSpec["kind"]> = Extract<NewJob, { kind: K }>;

/** What the job that holds a download is doing: it runs, waits in the queue, or is paused. */
export type RivalState = "running" | "queued" | "paused";

const ALREADY_MESSAGES: Record<RivalState, string> = {
  running: "This download is already running.",
  queued: "This download is already in the queue.",
  paused: "This download is paused. Resume it in Download History.",
};

export class AlreadyRunningError extends Error {
  constructor(
    public readonly runId: string,
    public readonly dir: string,
    public readonly state: RivalState = "running",
  ) {
    super(ALREADY_MESSAGES[state]);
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
      paused: readJson<PausedMarker>(path.join(dir, PAUSED_FILE)),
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
 * When the job's worker was started: the `started` marker's time (its file's time when the marker cannot be read yet),
 * undefined without a marker.
 */
function startedAt(dir: string, now: number): number | undefined {
  const file = path.join(dir, STARTED_FILE);
  const marker = readJson<MarkerFile>(file);
  if (marker && typeof marker.at === "number") return marker.at;
  const age = ageMs(file, now);
  return age === undefined ? undefined : now - age;
}

/**
 * finished: a result (claimed or not) exists. paused: a `paused` marker. queued: a `queued` marker and no `started`.
 * running: heartbeat younger than HEARTBEAT_STALE_MS, or the worker's identity is "same", or it is "unknown" and the
 * heartbeat is younger than UNKNOWN_DEAD_AFTER_MS. dead: otherwise. A worker that has not written its state since it
 * was started is starting for START_GRACE_MS from the `started` marker's time (from createdAt for a folder made
 * before there were markers), and dead after that.
 */
export async function jobLiveness(job: Job, now: number = Date.now()): Promise<Liveness> {
  if (job.result || job.claimed || hasResultFile(job.dir)) return "finished";
  // Read from the folder, not from `job`: a listing can be a moment old, and a paused or waiting job must never be
  // taken for a dead one and cleaned up. `queued` first, `started` last: a pump makes `started` before it removes
  // `queued`, so a job whose `queued` is gone when it is looked for has its `started` already. A pause or resume
  // renames one marker into the other between two looks; finding none of the three, the job is looked at once more.
  const markers = () => {
    const queued = fs.existsSync(path.join(job.dir, QUEUED_FILE));
    const paused = fs.existsSync(path.join(job.dir, PAUSED_FILE));
    return { queued, paused, started: startedAt(job.dir, now) };
  };
  let seen = markers();
  if (!seen.queued && !seen.paused && seen.started === undefined) seen = markers();
  if (seen.paused) return "paused";
  const started = seen.started;
  if (seen.queued && started === undefined) return "queued";
  const state = job.state;
  // A state older than the start is a previous run's (a resumed job): its worker is not this run's.
  if (!state || (started !== undefined && state.heartbeatAt < started)) {
    if (now - (started ?? job.spec.createdAt) < START_GRACE_MS) return "running";
    if (!state) return "dead";
  }
  const age = now - state.heartbeatAt;
  if (age < HEARTBEAT_STALE_MS) return "running";
  // A Mac that slept stops every heartbeat; only the process itself can tell a sleeping worker from a dead one.
  const identity = await isSameProcess(state.worker);
  if (identity === "same") return "running";
  if (identity === "unknown" && age < UNKNOWN_DEAD_AFTER_MS) return "running";
  // A dead recording's finish was just started (see reconcileDeadJob): its worker has not written its state yet.
  if (isLiveSpec(job.spec)) {
    const recovery = latestRecovery(job.dir, now);
    if (recovery.ageMs !== undefined && recovery.ageMs < START_GRACE_MS) return "running";
  }
  return "dead";
}

function ranksBefore(a: JobSpec, b: JobSpec): boolean {
  return a.createdAt !== b.createdAt ? a.createdAt < b.createdAt : a.runId < b.runId;
}

/**
 * The job with this key that comes first and runs, waits or is paused, counting `mine` as running: the same download
 * must not run twice, and one that waits or is paused would run beside it once it starts.
 */
async function firstRival(root: string, mine: JobSpec): Promise<{ job: Job; state: RivalState } | undefined> {
  let first: { job: Job; state: RivalState } | undefined;
  for (const job of listJobs(root)) {
    if (job.spec.key !== mine.key || job.spec.runId === mine.runId) continue;
    if (first ? !ranksBefore(job.spec, first.job.spec) : !ranksBefore(job.spec, mine)) continue;
    // A job that finished, even if nobody has settled it yet, does not block; neither does a dead one.
    const liveness = await jobLiveness(job);
    if (liveness === "running" || liveness === "queued" || liveness === "paused") first = { job, state: liveness };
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

/** Start a job's worker, detached so it outlives whoever started it. Rejects when no process came up. */
async function spawnWorker(worker: { path: string; execPath?: string }, args: string[]): Promise<void> {
  const child = spawn(worker.execPath ?? process.execPath, [worker.path, ...args], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  child.unref();
}

/**
 * Queue a job and move the queue: with a free slot its worker is started before this returns, otherwise it waits and
 * a later pump starts it. A live recording is started at once whatever the cap, and never waits. Resolves with the
 * job either way. Throws AlreadyRunningError when a job with the same key (kind, url, folder, format) runs, waits or
 * is paused.
 */
export async function startJob(env: JobEnv, job: NewJob): Promise<{ runId: string; dir: string }> {
  const runId = randomUUID();
  const createdAt = Math.max(Date.now(), lastCreatedAt + 1);
  lastCreatedAt = createdAt;
  const key = jobKey({ kind: job.init.kind, url: job.init.url, folder: job.init.folder, format: job.init.format });
  const worker = { path: env.workerPath, execPath: env.execPath };
  const stamped: NewJob =
    job.kind === "video" && job.live
      ? // The worker a settle starts again to finish this recording if this one dies.
        { ...job, worker, live: { ...job.live, worker } }
      : // Whichever pump starts it (another command's, a finishing worker's) starts this worker.
        { ...job, worker };
  const spec: JobSpec = { ...stamped, schema: 1, runId, key, createdAt };

  // Claim a place first and look for rivals after. Checking first and creating after would let two starts (a double
  // Enter, two commands) both see nothing and both start, because the check waits on other processes.
  const dir = createJobDir(env.jobsRoot, runId);
  try {
    writeJsonAtomic(path.join(dir, JOB_FILE), spec);
  } catch (error) {
    removeDir(dir);
    throw error;
  }

  // Every start runs the same election, so all of them agree on one winner: the running, waiting or paused job that
  // was created first. Until it is queued below this job reads as starting (no markers, inside the start grace), so a
  // rival's election counts it as running. The second look catches a rival whose folder appeared while the first look
  // waited on a process lookup.
  for (let look = 0; look < 2; look++) {
    let winner: { job: Job; state: RivalState } | undefined;
    try {
      winner = await firstRival(env.jobsRoot, spec);
    } catch (error) {
      removeDir(dir);
      throw error;
    }
    if (winner) {
      removeDir(dir);
      throw new AlreadyRunningError(winner.job.spec.runId, winner.job.dir, winner.state);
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

  const couldNotStart = (error: unknown) => {
    // No worker exists, so nothing can be writing to the folder.
    removeDir(dir);
    return new Error("The download could not be started.", { cause: error });
  };

  if (isLiveSpec(spec)) {
    // A recording has its own limit and never waits: it is started here, through the same `started` marker a pump
    // makes, so its start grace counts from the same moment.
    try {
      publishJsonExclusive(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now() } satisfies MarkerFile);
      await spawnWorker(worker, [dir]);
    } catch (error) {
      throw couldNotStart(error);
    }
    return { runId, dir };
  }

  // Queued only now, after the election and after the dead rivals were settled: a pump in another process could
  // otherwise start this job while a rival's tool still writes into its files, or before it was known to be the one.
  try {
    writeJsonAtomic(path.join(dir, QUEUED_FILE), { schema: 1, at: Date.now() } satisfies MarkerFile);
  } catch (error) {
    removeDir(dir);
    throw error;
  }
  let spawnFailure: { error: unknown } | undefined;
  try {
    const pumped = await pump(env);
    if (pumped.failed.has(dir)) spawnFailure = { error: pumped.failed.get(dir) };
  } catch {
    /* the job waits; the next pump starts it */
  }
  // This start's own pump could not start its worker: as before there was a queue, the start fails and leaves nothing.
  if (spawnFailure) throw couldNotStart(spawnFailure.error);
  return { runId, dir };
}

/** The cap from `env`, written to queue.json when it differs; without one, what queue.json says (no file: no cap). */
function queueCap(env: QueueEnv): number | null {
  const file = path.join(env.jobsRoot, QUEUE_FILE);
  const read = (): number | null | undefined => {
    const stored = readJson<QueueFile>(file);
    if (!stored) return undefined;
    return stored.max === null ? null : normalCap(stored.max);
  };
  if (env.maxAtOnce === undefined) return read() ?? null;
  const max = env.maxAtOnce === null ? null : normalCap(env.maxAtOnce);
  if (read() !== max || !fs.existsSync(file)) {
    try {
      fs.mkdirSync(env.jobsRoot, { recursive: true, mode: 0o700 });
      writeJsonAtomic(file, { schema: 1, max } satisfies QueueFile);
    } catch {
      /* this pump uses the cap it was given; the next one writes it again */
    }
  }
  return max;
}

/** A cap is a whole number of at least 1 (a cap of 0 would never start anything); anything else is no cap. */
function normalCap(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(1, Math.floor(value));
}

/**
 * Start waiting jobs while slots are free. No lock: each start is claimed by making the job's `started` marker
 * exclusively, so two pumps never start one job twice, and both see the waiting jobs in the same order (createdAt,
 * runId). A job one pump lost to another is counted as running by both.
 */
async function pump(
  env: QueueEnv,
  now: number = Date.now(),
): Promise<{ started: string[]; failed: Map<string, unknown> }> {
  const started: string[] = [];
  const failed = new Map<string, unknown>();
  const cap = queueCap(env);
  const all = await Promise.all(
    listJobs(env.jobsRoot).map(async (job) => ({ job, liveness: await jobLiveness(job, now) })),
  );
  // Recordings have their own limit and take no slot.
  const running = all.filter((j) => j.liveness === "running" && !isLiveSpec(j.job.spec)).map((j) => j.job);
  const waiting = all
    .filter((j) => j.liveness === "queued" && !isLiveSpec(j.job.spec))
    .map((j) => j.job)
    .sort((a, b) => (ranksBefore(a.spec, b.spec) ? -1 : 1));
  let free = cap === null ? Infinity : cap - running.length;
  // The batches' sites that already have a job running: one link of a batch per site at a time.
  const busy = new Set<string>();
  const batchKey = (spec: JobSpec) => (spec.batch ? `${spec.batch.id}\n${spec.batch.site}` : undefined);
  for (const job of running) {
    const key = batchKey(job.spec);
    if (key) busy.add(key);
  }

  for (const job of waiting) {
    if (free <= 0) break;
    const key = batchKey(job.spec);
    if (job.spec.batch?.oneAtATime && key && busy.has(key)) continue;
    let claimed: boolean;
    try {
      claimed = publishJsonExclusive(path.join(job.dir, STARTED_FILE), {
        schema: 1,
        at: Date.now(),
      } satisfies MarkerFile);
    } catch {
      // The folder is gone (cancelled and removed) or refuses a write: it is no job to start now.
      continue;
    }
    // Paused or ended (a cancel of a waiting job) while this pump looked: no worker, and no slot taken.
    if (fs.existsSync(path.join(job.dir, PAUSED_FILE)) || hasResultFile(job.dir)) continue;
    // Lost: another pump started it a moment ago, so it runs and takes its slot all the same.
    free--;
    if (key) busy.add(key);
    if (!claimed) continue;
    try {
      const worker = job.spec.worker;
      if (!worker) throw new Error(`No worker is named in ${job.dir}`);
      await spawnWorker(worker, [job.dir]);
      started.push(job.dir);
    } catch (error) {
      // `started` stays without a worker: the job reads as dead once the start grace is over and is settled as an
      // interrupted one, like any job whose worker never came up.
      failed.set(job.dir, error);
    }
    try {
      fs.rmSync(path.join(job.dir, QUEUED_FILE), { force: true });
    } catch {
      /* `started` is what counts; a `queued` left beside it changes nothing */
    }
  }
  return { started, failed };
}

/**
 * Start waiting jobs while slots are free (see `pump`); the folders of the jobs it started. Never throws: a pump
 * that fails leaves the queue as it was, and the next one moves it.
 */
export async function pumpQueue(env: QueueEnv, now: number = Date.now()): Promise<string[]> {
  try {
    return (await pump(env, now)).started;
  } catch {
    return [];
  }
}

/**
 * Start Now: start a waiting job whatever the cap. False when it no longer waits (another pump started it, it was
 * paused or it ended) or its worker could not be started; the job is then settled as any job whose worker never came
 * up.
 */
export async function startQueuedNow(dir: string): Promise<boolean> {
  try {
    const job = readJob(dir);
    if (!job || (await jobLiveness(job)) !== "queued") return false;
    if (!publishJsonExclusive(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now() } satisfies MarkerFile)) {
      return false;
    }
    if (fs.existsSync(path.join(dir, PAUSED_FILE)) || hasResultFile(dir)) return false;
    let ok = false;
    try {
      if (!job.spec.worker) throw new Error(`No worker is named in ${dir}`);
      await spawnWorker(job.spec.worker, [dir]);
      ok = true;
    } catch {
      /* `started` stays without a worker, which reads as dead after the grace */
    }
    fs.rmSync(path.join(dir, QUEUED_FILE), { force: true });
    return ok;
  } catch {
    return false;
  }
}

/**
 * What a view adds to a job's snapshot while it waits or is paused: for a waiting job, how many waiting jobs start
 * before it (from `all`, a listing the caller already has, with liveness); for a paused one, why. Undefined otherwise.
 */
export function queueOverlay(
  job: Job,
  liveness: Liveness,
  all: { job: Job; liveness: Liveness }[],
): QueueSnapshot | undefined {
  if (liveness === "paused")
    return job.paused?.reason === "blocked" ? { state: "paused", reason: "blocked" } : { state: "paused" };
  if (liveness !== "queued") return undefined;
  const ahead = all.filter(
    (other) =>
      other.liveness === "queued" && other.job.spec.runId !== job.spec.runId && ranksBefore(other.job.spec, job.spec),
  ).length;
  return { state: "queued", ahead };
}

export type { StopMode };

/** The stop a job's stop file asks for, or undefined without one. Anything but `finish` is a cancel. */
export function stopModeOf(dir: string): StopMode | undefined {
  let text: string;
  try {
    text = fs.readFileSync(path.join(dir, STOP_FILE), "utf8").trim();
  } catch {
    return undefined;
  }
  return text === "finish" ? "finish" : "cancel";
}

/**
 * Ask the worker to stop: `cancel` ends the download and removes what it left (Discard Recording), `finish` ends a
 * live recording and keeps it (Stop and Save; any other job takes it as a cancel). A cancel is never turned into a
 * finish: the worker may already be discarding, and a stop that has to end the worker relies on the cancel still
 * being there when the worker reads the file on its way out.
 */
export function requestStop(dir: string, mode: StopMode = "cancel"): void {
  const file = path.join(dir, STOP_FILE);
  if (mode === "finish" && stopModeOf(dir) === "cancel") return;
  // Written whole under a temporary name and renamed: the worker reads the file as soon as it exists, and an empty
  // one caught between its creation and its write would be taken for a cancel.
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, mode, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (error) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* the temporary file stays behind */
    }
    throw error;
  }
}

function requireJob(dir: string): Job {
  const job = readJob(dir);
  if (!job) throw new Error(`No readable ${JOB_FILE} in ${dir}`);
  return job;
}

/**
 * Wait until the job has a result, reconciling it if its worker died. `onJob` runs on each look, with the job's
 * liveness; a job that reads as finished but whose result cannot be read is given a few polls and then reported. A
 * waiting or paused job is never dead. While the job waits the watcher moves the queue itself every WAITING_PUMP_MS:
 * the worker whose end would have started it may have been killed, and nothing else may be open to pump.
 */
async function waitForResult(
  dir: string,
  o: { pollMs: number; signal?: AbortSignal; onJob?: (job: Job, liveness: Liveness) => void },
): Promise<JobResult> {
  let unreadable = 0;
  let pumpedAt = Date.now();
  for (;;) {
    if (o.signal?.aborted) throw new AbortError();
    const job = requireJob(dir);
    if (job.result) {
      o.onJob?.(job, "finished");
      return job.result;
    }
    const liveness = await jobLiveness(job);
    o.onJob?.(job, liveness);
    // An aborted watcher does nothing more, settling a dead job included.
    if (o.signal?.aborted) throw new AbortError();
    if (liveness === "queued" && Date.now() - pumpedAt >= WAITING_PUMP_MS) {
      pumpedAt = Date.now();
      await pumpQueue({ jobsRoot: path.dirname(dir) });
    }
    if (liveness === "dead") {
      const settled = await reconcileDeadJob(job);
      if (settled) return settled;
      // A recording is being finished by a worker started for it; its result comes as any worker's does.
    }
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
 *
 * `finish` (Stop and Save) on a live recording never signals the worker: finishing hours of recording can take minutes,
 * and a worker that is alive is waited for however long that takes. A worker that dies is reconciled, which finishes
 * the recording. On any other job `finish` is a cancel.
 */
export async function stopJob(dir: string, o?: { graceMs?: number; mode?: StopMode }): Promise<JobResult> {
  const finish = o?.mode === "finish" && isLiveSpec(requireJob(dir).spec);
  requestStop(dir, finish ? "finish" : "cancel");
  if (finish) return waitForResult(dir, { pollMs: POLL_MS });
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
 *
 * A live recording with files on disk is never cleaned up: it is finished instead (`reconcileDeadRecording`), by a
 * worker started for it, and this resolves with undefined while that runs. Its result comes later, as any worker's.
 */
export async function reconcileDeadJob(job: Job): Promise<JobResult | undefined> {
  const { dir, spec } = job;
  // A finished job is never cleaned up: the recorded lists can name files the user wants.
  const before = existingResult(dir);
  if (before) return before;
  const state = readJson<JobState>(path.join(dir, STATE_FILE)) ?? job.state;
  const cancelled = stopModeOf(dir) === "cancel";
  if (isLiveSpec(spec) && state?.live && state.live.phase !== "waiting" && !cancelled) {
    return reconcileDeadRecording(job, state);
  }
  // A worker misjudged as dead (asleep through its start, or unknown for a long time) sees this within a second and
  // stops its tool instead of running on after the job was declared over.
  requestStop(dir);

  if (cancelled && state && isLiveSpec(spec) && state.live) {
    // A recording the person asked to discard before its worker died: its files go, as the worker would have let them.
    await Promise.all(state.children.map((child) => killIdentified(child)));
    const meanwhile = existingResult(dir);
    if (meanwhile) return meanwhile;
    for (const file of state.live.leftovers) removeQuietly(file);
    // A finish that died part way left its temporary file, which the state never names.
    removeRecordingTemps(state.live.leftovers);
    return publishResult(job, state, { ok: false, error: { name: "AbortError", message: "aborted" } });
  }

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

  return publishResult(job, state, { ok: false, error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE } });
}

function removeQuietly(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    /* what could not be removed stays */
  }
}

/** Write a dead job's result unless another command wrote one first; returns the result now on disk. */
function publishResult(job: Job, state: JobState | undefined, outcome: JobResult["outcome"]): JobResult {
  const { dir, spec } = job;
  // Exclusive: two commands may settle the same dead job at once, and the second must not write over the first.
  publishJsonExclusive(path.join(dir, RESULT_FILE), {
    schema: 1,
    runId: spec.runId,
    // When the worker was last known to be alive, not when somebody noticed it was gone.
    finishedAt: state?.heartbeatAt ?? spec.createdAt,
    savedCount: state?.savedCount ?? 0,
    outcome,
    snapshot: state?.snapshot ?? new DownloadSession(spec.init, spec.createdAt).getSnapshot(),
  });
  const result = readResult(dir);
  if (!result) throw new Error(`The result in ${dir} cannot be read`);
  return result;
}

/** The files that hold a dead recording, existing ones only, never a finish's temporary file. */
function recordingOnDisk(state: JobState): string[] {
  return (state.live?.leftovers ?? []).filter((file) => {
    if (isFinishingTemp(file)) return false;
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
}

/**
 * A live recording whose worker died, with no cancel asked for. Its tools are ended first (identity proven), so
 * nothing writes to its files any more. Then a worker is started to finish it from the files its state named: a
 * finish of hours of recording can take minutes, longer than a command lives and far longer than a command's start
 * may wait. Each start is marked `recovering.<n>`, made exclusively, so two commands never start two finishes of
 * one recording; the mark also tells a worker that was in fact alive to end its tools and let the files be. While
 * the finish runs the job reads as running, and its worker writes the result: `endedBy: "interrupted"`, or an
 * InterruptedError naming the kept files. After MAX_RECOVERIES finishes that died, or with nothing to start one
 * with, the files are named in an InterruptedError and left where they are. Nothing is ever deleted here.
 */
async function reconcileDeadRecording(job: Job, state: JobState): Promise<JobResult | undefined> {
  const { dir, spec } = job;
  await Promise.all(state.children.map((child) => killIdentified(child)));
  const meanwhile = existingResult(dir);
  if (meanwhile) return meanwhile;

  const files = recordingOnDisk(state);
  // Died before anything was recorded: an ordinary interrupted job, with nothing to delete either.
  if (files.length === 0) {
    removeRecordingTemps(state.live?.leftovers ?? []);
    return publishResult(job, state, {
      ok: false,
      error: { name: "InterruptedError", message: INTERRUPTED_MESSAGE },
    });
  }
  // Nobody finishes it any more: the files are named and left, and a dead finish's temporary file goes, so that
  // nothing but the recording is left beside them.
  const kept = (reason: string) => {
    removeRecordingTemps(files);
    return publishResult(job, state, {
      ok: false,
      error: { name: "InterruptedError", message: new FinishError(reason, files).message, kept: files },
    });
  };

  const { attempt, ageMs } = latestRecovery(dir);
  // Started a moment ago by another command; its worker has not written its state yet.
  if (ageMs !== undefined && ageMs < START_GRACE_MS) return undefined;
  const worker = spec.kind === "video" ? spec.live?.worker : undefined;
  if (!worker) return kept("the worker that would finish it is not known");
  // A worker that is not there (the extension was moved or removed) would fail every attempt in the same way.
  if (!fs.existsSync(worker.path)) return kept("the worker that would finish it could not be started");
  if (attempt >= MAX_RECOVERIES) return kept("every attempt to finish it stopped part way");
  // Exactly one command makes each mark; the others leave the finish to it.
  const next = attempt + 1;
  if (!publishJsonExclusive(recoveryFile(dir, next), { schema: 1, at: Date.now() })) return undefined;
  try {
    // The worker is told which attempt it is: one that boots late, after a later attempt was marked, then knows
    // it is not the newest and lets the recording be. Started directly, never through the queue.
    await spawnWorker(worker, [dir, String(next)]);
  } catch {
    // No worker came up, and this command holds the newest mark, so nobody else is finishing it. Trying again
    // would fail the same way (no runtime, no permission), so the files are named now.
    return kept("the worker that would finish it could not be started");
  }
  return undefined;
}

/**
 * A job's latest progress, as the views show it; a job whose worker has not written any yet is still preparing.
 *
 * A recording reads as finishing as soon as its worker says so in `state.live`, and while a worker started after
 * the first one died converts it (`recovering.<n>`): that worker's progress is still the dead one's until it writes
 * its own, which would show a recording that records on.
 */
export function jobSnapshot(job: Job): DownloadSnapshot {
  const snapshot = job.state?.snapshot ?? new DownloadSession(job.spec.init, job.spec.createdAt).getSnapshot();
  if (!isLiveSpec(job.spec) || snapshot.status !== "running") return snapshot;
  const finishing = job.state?.live?.phase === "finishing" || latestRecovery(job.dir).attempt > 0;
  const phase: LivePhase = finishing
    ? "finishing"
    : (job.state?.live?.phase ?? snapshot.live?.phase ?? (job.spec.options.live.wait ? "waiting" : "recording"));
  const wait = snapshot.live?.wait || job.spec.options.live.wait !== undefined;
  if (
    snapshot.live?.phase === phase &&
    Boolean(snapshot.live.wait) === wait &&
    (!finishing || snapshot.stage === "process")
  ) {
    return snapshot;
  }
  return {
    ...snapshot,
    ...(finishing ? { stage: "process" as const } : {}),
    live: { ...snapshot.live, phase, ...(wait ? { wait } : {}) },
  };
}

/**
 * The live recordings that run, a wait for a stream that has not started included, and one whose worker is still
 * starting. A recording being finished no longer records and is not counted.
 */
export async function runningRecordings(env: JobEnv): Promise<Job[]> {
  const jobs = listJobs(env.jobsRoot).filter(
    (job) => isLiveSpec(job.spec) && job.state?.live?.phase !== "finishing" && latestRecovery(job.dir).attempt === 0,
  );
  const checked = await Promise.all(
    jobs.map(async (job) => ((await jobLiveness(job)) === "running" ? job : undefined)),
  );
  return checked.filter((job): job is Job => job !== undefined);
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
  let overlaid = false;
  try {
    return await waitForResult(dir, {
      pollMs: o.pollMs ?? POLL_MS,
      signal: o.signal,
      onJob: (job, liveness) => {
        if (!o.onSnapshot) return;
        // A waiting or paused job has no worker to write progress: it is shown from what it was asked for (or from
        // its last run's progress), with where it stands in the queue.
        const queue = waitingOverlay(job, liveness);
        // A job that just left the queue is shown without its place in it until its worker writes progress.
        if (!job.state && !queue && !overlaid) return;
        overlaid = queue !== undefined;
        const snapshot = queue ? { ...jobSnapshot(job), queue } : jobSnapshot(job);
        const text = JSON.stringify(snapshot);
        if (text === last) return;
        last = text;
        o.onSnapshot(snapshot);
      },
    });
  } finally {
    o.signal?.removeEventListener("abort", onAbort);
    if (refresh) clearInterval(refresh);
  }
}

/**
 * queueOverlay for one watched job. Only a job with a `queued` marker can be waiting, so only those are looked at to
 * count the jobs ahead of it.
 */
function waitingOverlay(job: Job, liveness: Liveness): QueueSnapshot | undefined {
  if (liveness === "paused") return queueOverlay(job, liveness, []);
  if (liveness !== "queued") return undefined;
  const root = path.dirname(job.dir);
  const others: { job: Job; liveness: Liveness }[] = [];
  for (const other of listJobs(root)) {
    if (other.spec.runId === job.spec.runId || !ranksBefore(other.spec, job.spec)) continue;
    if (!fs.existsSync(path.join(other.dir, QUEUED_FILE))) continue;
    // Synchronously judged: a job with `queued` and without `paused`, `started` or a result waits.
    const waits =
      !other.paused &&
      !fs.existsSync(path.join(other.dir, PAUSED_FILE)) &&
      !fs.existsSync(path.join(other.dir, STARTED_FILE)) &&
      !hasResultFile(other.dir);
    if (waits) others.push({ job: other, liveness: "queued" });
  }
  return queueOverlay(job, liveness, others);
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
      // Its own words: a transcript's refusal is not a video's.
      return new LiveStreamError(error.message || undefined);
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
 * Every rejection after the start carries `runId`, `dir` and `savedCount`. `stopSignal` stops the job (a cancel:
 * Stop Download, Discard Recording, Cancel Waiting). `finishSignal` ends a live recording and saves it (Stop and
 * Save); the job's value is then the saved recording, however long finishing it takes. It is a second signal, not a
 * reason on the first, so a Discard Recording can still follow a Stop and Save that is saving. On any other job a
 * finish is a cancel; before the start, either is.
 */
export async function runBackgroundJob<K extends keyof JobValues>(
  env: JobEnv,
  job: NewJobOf<K>,
  o: { onSnapshot?: (s: DownloadSnapshot) => void; stopSignal?: AbortSignal; finishSignal?: AbortSignal },
): Promise<{ value: JobValues[K]; savedCount: number; runId: string; dir: string }> {
  if (o.stopSignal?.aborted || o.finishSignal?.aborted) throw new AbortError();
  const { runId, dir } = await startJob(env, job);
  // stopJob, not only the stop file: a frozen worker would otherwise keep this command waiting for good.
  const onStop = (mode: StopMode) => () => {
    stopJob(dir, { mode }).catch(() => undefined);
  };
  const onCancel = onStop("cancel");
  const onFinish = onStop("finish");
  o.stopSignal?.addEventListener("abort", onCancel, { once: true });
  o.finishSignal?.addEventListener("abort", onFinish, { once: true });
  if (o.stopSignal?.aborted) onCancel();
  else if (o.finishSignal?.aborted) onFinish();
  try {
    await watchJob(dir, { onSnapshot: o.onSnapshot, owner: true });
  } catch (error) {
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), { runId, dir, savedCount: 0 });
  } finally {
    o.stopSignal?.removeEventListener("abort", onCancel);
    o.finishSignal?.removeEventListener("abort", onFinish);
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
  o: { onSnapshot?: (s: DownloadSnapshot) => void; stopSignal?: AbortSignal; finishSignal?: AbortSignal },
): Promise<{ result: VideoDownloadResult; savedCount: number; runId: string; dir: string }> {
  const { value, ...rest } = await runBackgroundJob(env, job, o);
  return { result: value, ...rest };
}
