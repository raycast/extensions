import fs from "node:fs";
import path from "node:path";
import { DownloadSession, DownloadSnapshot } from "../download-session.js";
import { entryFromSnapshot, recordDownload } from "../history.js";
import {
  RESERVATION_MAX_HOLD_MS,
  isYouTubeRateLimitError,
  recordYouTubeRateLimitHit,
  renewReservation,
  settleReservation,
} from "../rate-limit.js";
import { followsRoot, readFollow } from "../follow-store.js";
import { JobOutcome, describeJobOutcome, downloadsCounted } from "../job-outcome.js";
import type { VideoDownloadResult } from "../ytdlp.js";
import {
  CLAIMED_FILE,
  FileValue,
  JobResult,
  RESULT_FILE,
  SETTLED_FILE,
  TranscriptJobSpec,
  VideoJobSpec,
  WATCH_FILE,
  WATCH_FRESH_MS,
  WebsiteValue,
  ageMs,
  listJobDirs,
} from "./files.js";
import {
  Job,
  JobEnv,
  claimResult,
  jobLiveness,
  jobOf,
  markSettled,
  pumpQueue,
  readJob,
  reconcileDeadJob,
} from "./client.js";
import { batchesNotYetTold, notifyBatchIfDone } from "./batch-notify.js";
import { notify as systemNotify } from "../../worker/notify.js";

// The bookkeeping a download's command would have done had it been open when the download finished: the history entry,
// the YouTube cooldown and the hourly count. The worker cannot reach LocalStorage, so whichever command starts next
// does it, stamped with the time the job finished.

/** How long a settled job's folder is kept. */
export const KEEP_SETTLED_MS = 3 * 24 * 60 * 60 * 1000;
/** A claim older than this was left by a command that ended before it settled the job. */
export const CLAIM_STALE_MS = 60_000;

export type SettledJob = { runId: string; outcome: JobOutcome; snapshot: DownloadSnapshot };

/** End `session` with what `outcome` says, at `finishedAt`. */
export function finishSession(session: DownloadSession, outcome: JobOutcome, finishedAt: number): void {
  const { status, title, message } = outcome;
  if (status === "done") {
    session.succeed({ filePath: outcome.filePath || undefined, title, message, ...outcome.list }, finishedAt);
  } else {
    session.fail({ title, message, cancelled: status === "cancelled", ...outcome.list }, finishedAt);
  }
}

/**
 * The cooldown a video job's YouTube block starts, and the words for it; undefined when it was not blocked. A
 * transcript job starts one only when the audio download of a transcript made on this computer was refused, as an audio
 * download's would: a caption failure stays as it always was.
 */
async function youtubeNotice(
  spec: VideoJobSpec | TranscriptJobSpec,
  result: JobResult,
): Promise<{ title: string; message: string } | undefined> {
  if (!spec.youtube) return undefined;
  let failure: string | undefined;
  if (spec.kind === "transcript") {
    const { outcome } = result;
    if (outcome.ok || outcome.error.name !== "LocalTranscriptError" || outcome.error.step !== "audio") return undefined;
    failure = outcome.error.message;
  } else {
    // A video job's runner wrote a video download's result.
    failure = result.outcome.ok ? (result.outcome.value as VideoDownloadResult).failure : result.outcome.error.message;
  }
  if (failure === undefined || !isYouTubeRateLimitError(failure)) return undefined;
  return recordYouTubeRateLimitHit({
    url: spec.init.url,
    cookiesFromBrowser: spec.youtube.cookiesFromBrowser,
    session: spec.youtube.session,
    error: failure,
    now: result.finishedAt,
  });
}

/**
 * The history entry, cooldown and limit count for one claimed result. Idempotent: the history entry's id is the runId
 * and the reservation is counted once. Ends by marking the job settled. Throws when the entry could not be saved: the
 * job stays unsettled and is settled again once its claim has gone stale.
 */
export async function settleClaimed(job: Job, result: JobResult): Promise<SettledJob> {
  const { spec } = job;
  // Every step below can run twice (a claim that went stale is settled again) and must leave things as one run would:
  // the cooldown takes the later end of what is stored and the same time, the reservation id is counted once, and the
  // history entry replaces its own id. The settled mark comes last, so a crash before it is repaired by running again.
  // Only a video job and the audio download of a transcript made on this computer count against YouTube's limits, so only
  // they can start the cooldown.
  const notice = spec.kind === "video" || spec.kind === "transcript" ? await youtubeNotice(spec, result) : undefined;

  const outcome = describeJobOutcome(spec, result, notice);

  // A webpage's title is known only once the page has been read, so it is in the value and not in the order the
  // snapshot started from. The save-webpage tool's own entry has it, and an entry settled again must not lose it.
  const pageTitle = !result.outcome.ok
    ? undefined
    : spec.kind === "website"
      ? (result.outcome.value as WebsiteValue).title
      : // A file link that was a page, saved as one.
        spec.kind === "file"
        ? (result.outcome.value as FileValue).page?.title
        : undefined;
  const session = new DownloadSession(spec.init, result.snapshot.startedAt);
  // Onto the worker's snapshot, not the init: `adopt` replaces the session's snapshot, init and all, with the worker's.
  session.adopt(!result.snapshot.title && pageTitle ? { ...result.snapshot, title: pageTitle } : result.snapshot);
  finishSession(session, outcome, result.finishedAt);
  const snapshot = session.getSnapshot();

  // The count before the history entry, which takes about half a second: a command unloaded during that write leaves
  // the claim fresh for a minute, in which every other command skips the job, and its downloads must count meanwhile.
  if ((spec.kind === "video" || spec.kind === "transcript") && spec.reservation)
    await settleReservation(spec.reservation, downloadsCounted(spec, result), result.finishedAt);
  // A list that found everything saved already is not a download to list.
  const listed = !(spec.unlisted && outcome.status === "done");
  if (outcome.list?.items !== 0 && listed && !(await recordDownload(entryFromSnapshot(snapshot, spec.runId)))) {
    throw new Error("The download could not be saved to Download History.");
  }
  markSettled(job.dir);
  return { runId: spec.runId, outcome, snapshot };
}

/**
 * Settle the job a failed `runBackgroundJob` names (see `jobOf`; a started job's own `{ runId, dir }` names itself) now,
 * rather than a minute later from another command: its history entry takes the job's own words. Never throws: the
 * error the caller is about to throw is the one that must surface.
 */
export async function settleFailed(error: unknown): Promise<void> {
  const job = jobOf(error);
  if (!job) return;
  try {
    const claimed = readJob(job.dir);
    if (claimed?.result) await settleClaimed(claimed, claimed.result);
  } catch {
    /* settled at a later start */
  }
}

/**
 * How a job ended, for a command that watched it while another command settled it: the words its history entry got,
 * without the cooldown notice (the settling command started that). Undefined when the result cannot be read.
 */
export function settledOutcome(dir: string): { outcome: JobOutcome; finishedAt: number } | undefined {
  const job = readJob(dir);
  if (!job?.result) return undefined;
  const { spec, result } = job;
  const outcome = describeJobOutcome(spec, result);
  return { outcome, finishedAt: result.finishedAt };
}

function removeDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* tried again at the next start */
  }
}

/** True when a command touched the job's watching file within WATCH_FRESH_MS: it is there to settle the job itself. */
function watched(job: Job, now: number): boolean {
  const age = ageMs(path.join(job.dir, WATCH_FILE), now);
  return age !== undefined && age <= WATCH_FRESH_MS;
}

/** Whether a followed channel hasn't been told yet how this job ended: only its folder says it (see follow-check.ts). */
function awaited({ dir, spec }: Job): boolean {
  if (!spec.batch) return false;
  const follow = readFollow(followsRoot(path.dirname(path.dirname(dir))), spec.batch.id);
  return !!follow?.queued.some(({ runId }) => runId === spec.runId);
}

async function settleJob(job: Job, now: number): Promise<SettledJob | undefined> {
  const { dir } = job;
  if (job.settled) {
    const age = ageMs(path.join(dir, SETTLED_FILE), now);
    if (age !== undefined && age > KEEP_SETTLED_MS && !awaited(job)) removeDir(dir);
    return undefined;
  }
  if (job.claimed) {
    // A fresh claim belongs to a command that is settling the job right now.
    const age = ageMs(path.join(dir, CLAIMED_FILE), now);
    if (!job.result) {
      // A claimed result nobody can read (damaged, or another schema) is never settled, so nothing else removes it.
      if (age !== undefined && age > KEEP_SETTLED_MS) removeDir(dir);
      return undefined;
    }
    if (age === undefined || age <= CLAIM_STALE_MS) return undefined;
    return settleClaimed(job, job.result);
  }
  if (job.result) {
    if (watched(job, now)) return undefined;
    const claimed = claimResult(dir);
    return claimed ? settleClaimed(job, claimed) : undefined;
  }
  // An unclaimed result nobody can read (damaged, or another schema) is never settled either.
  const unreadable = ageMs(path.join(dir, RESULT_FILE), now);
  if (unreadable !== undefined) {
    if (unreadable > KEEP_SETTLED_MS) removeDir(dir);
    return undefined;
  }
  const liveness = await jobLiveness(job, now);
  if (liveness === "dead") {
    // A command watching the job notices the dead worker as well, and settles the job itself.
    if (watched(job, now)) return undefined;
    await reconcileDeadJob(job);
    const claimed = claimResult(dir);
    return claimed ? settleClaimed(job, claimed) : undefined;
  }
  // Renewed no longer than the command that started it would have held it: a job that runs for days must not keep
  // its slots from every other download all that time. A waiting job holds its reservation as a running one does: it
  // was counted when it was queued. A paused one is not renewed; it is counted at its real end all the same.
  if (
    (liveness === "running" || liveness === "queued") &&
    (job.spec.kind === "video" || job.spec.kind === "transcript") &&
    job.spec.reservation &&
    now - job.spec.createdAt <= RESERVATION_MAX_HOLD_MS
  ) {
    await renewReservation(job.spec.reservation, now);
  }
  return undefined;
}

/**
 * Settle every finished job no command is watching, reconcile dead ones, renew running and waiting ones'
 * reservations, delete settled folders older than KEEP_SETTLED_MS that no followed channel waits for, and then move the queue: the slots of jobs that
 * ended while nothing was open are free now. A waiting or paused job is never reconciled. Never throws.
 *
 * Last, a batch of links that is over and has not had its notification gets it (see `notifyBatchIfDone`): its last
 * job may have ended with no worker to post it (removed from the queue, stopped while paused, closed as dead), or
 * while a command showed it. `seen`: the batches whose outcome the view this settle runs in shows (all of them in
 * Download History, the job's own in a download's view); such a batch is marked as told without a notification.
 * `notify` is for tests.
 */
export async function settleFinishedJobs(
  env: JobEnv,
  now: number = Date.now(),
  o: { seen?: (batchId: string) => boolean; notify?: (title: string, message: string) => Promise<void> } = {},
): Promise<SettledJob[]> {
  const settled: SettledJob[] = [];
  // Batches a job settled here belongs to: one whose mark folder went (paused for days) is looked at all the same.
  const batches = new Set<string>();
  let dirs: string[] = [];
  try {
    dirs = listJobDirs(env.jobsRoot);
  } catch {
    return settled;
  }
  for (const dir of dirs) {
    // One job that cannot be settled (a folder removed half way, storage that refuses a write) does not keep the others
    // from it. It stays unsettled, and the next start tries again once its claim has gone stale.
    try {
      const job = readJob(dir);
      if (!job) {
        // A folder without a readable order is never listed, so nothing else would ever remove it.
        const age = ageMs(dir, now);
        if (age !== undefined && age > KEEP_SETTLED_MS) removeDir(dir);
        continue;
      }
      const done = await settleJob(job, now);
      if (done) settled.push(done);
      if (done && job.spec.batch?.notify) batches.add(job.spec.batch.id);
    } catch {
      /* tried again at the next start */
    }
  }
  await pumpQueue({ jobsRoot: env.jobsRoot, maxAtOnce: env.maxAtOnce });
  for (const id of new Set([...batches, ...batchesNotYetTold(env.jobsRoot)])) {
    try {
      await notifyBatchIfDone(env.jobsRoot, id, o.notify ?? systemNotify, now, { seen: o.seen?.(id) });
    } catch {
      /* looked at again at the next start */
    }
  }
  return settled;
}
