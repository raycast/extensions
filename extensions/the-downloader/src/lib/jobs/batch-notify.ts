import fs from "node:fs";
import path from "node:path";
import { describeJobOutcome } from "../job-outcome.js";
import {
  PAUSED_FILE,
  PausedMarker,
  VIEW_FILE,
  WATCH_FILE,
  WATCH_FRESH_MS,
  ageMs,
  publishJsonExclusive,
  readJson,
  writeJsonAtomic,
} from "./files.js";
import { jobLiveness, listJobs } from "./client.js";

// The one notification a batch of links gets (Download Links), when its last job ends. Its jobs are told not to notify
// one by one; whoever sees the batch over first posts it, and only one does: a worker that ends a job of it, the
// command that queued it, or the settle step of any command (a job removed from the queue, a paused one stopped, a
// dead one closed: none of them has a worker to post it). Worker-safe: nothing here reaches Raycast or React.

/**
 * In the jobs root, one folder per batch that asked for a notification: `batch-<id>`. It is no job (it has no job.json),
 * so the settle step removes it once it has not changed for as long as settled jobs are kept; nothing piles up.
 */
const BATCH_MARK_PREFIX = "batch-";
/** In the batch's folder while its command is still queueing it: its last job may not exist yet. */
const OPEN_FILE = "open";
/** Made exclusively by whoever posts the notification, so two jobs ending at once post one. */
const NOTIFIED_FILE = "notified";
/**
 * An `open` mark older than this was left by a command that ended half way through queueing. The command renews it
 * before each link, and queueing one link takes moments, so a minute without a renewal means it is gone.
 */
export const BATCH_OPEN_STALE_MS = 60_000;

const NOTIFY_TITLE = "The Downloader";

/** A batch id is a UUID the command made; anything else is not used as a folder name. */
function markDir(root: string, id: string): string | undefined {
  return /^[A-Za-z0-9-]{1,64}$/.test(id) ? path.join(root, `${BATCH_MARK_PREFIX}${id}`) : undefined;
}

/** Called before the batch's first job is queued: until `closeBatch`, no job of it posts the notification. */
export function openBatch(root: string, id: string): void {
  const dir = markDir(root, id);
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeJsonAtomic(path.join(dir, OPEN_FILE), { schema: 1, at: Date.now() });
  } catch {
    /* without the mark a job that ends before the batch is queued may post early; nothing else goes wrong */
  }
}

/** Called once every job of the batch is queued (or none was): the batch's folder goes when nothing was queued. */
export function closeBatch(root: string, id: string, queued: boolean): void {
  const dir = markDir(root, id);
  if (!dir) return;
  try {
    if (queued) fs.rmSync(path.join(dir, OPEN_FILE), { force: true });
    else fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* an `open` left behind goes stale */
  }
}

function stillOpen(dir: string, now: number): boolean {
  const age = ageMs(path.join(dir, OPEN_FILE), now);
  return age !== undefined && age < BATCH_OPEN_STALE_MS;
}

/**
 * How a batch's jobs ended; undefined while one of them still runs, waits or is paused. A direct file that paused
 * itself when its connection stayed lost counts as `interrupted`, not as one still to come: nobody paused it, so the
 * batch's one notification is how the person learns of it. Resumed later, it ends without a second one.
 */
export async function batchCounts(
  root: string,
  id: string,
  now: number = Date.now(),
): Promise<{ saved: number; failed: number; interrupted: number; shown: boolean } | undefined> {
  let saved = 0;
  let failed = 0;
  let interrupted = 0;
  let shown = false;
  const fresh = (dir: string, file: string) => {
    const age = ageMs(path.join(dir, file), now);
    return age !== undefined && age <= WATCH_FRESH_MS;
  };
  for (const job of listJobs(root)) {
    if (job.spec.batch?.id !== id) continue;
    const liveness = await jobLiveness(job, now);
    if (liveness === "paused" && readJson<PausedMarker>(path.join(job.dir, PAUSED_FILE))?.reason === "interrupted") {
      interrupted++;
      continue;
    }
    if (liveness === "running" || liveness === "queued" || liveness === "paused") return undefined;
    if (fresh(job.dir, WATCH_FILE) || fresh(job.dir, VIEW_FILE)) shown = true;
    // A dead job is settled as interrupted by the next command: a failure.
    if (!job.result) {
      failed++;
      continue;
    }
    const said = describeJobOutcome(job.spec, job.result);
    // A job the person stopped is not counted either way.
    if (said.status === "done") saved++;
    else if (said.status === "failed") failed++;
  }
  return { saved, failed, interrupted, shown };
}

/**
 * `Batch finished · 9 saved, 1 failed`, naming only what is there (and `1 paused: the connection was lost`);
 * undefined when nothing was saved, failed or paused itself.
 */
export function batchFinishedText(counts: { saved: number; failed: number; interrupted?: number }): string | undefined {
  const parts = [
    counts.saved > 0 ? `${counts.saved} saved` : "",
    counts.failed > 0 ? `${counts.failed} failed` : "",
    (counts.interrupted ?? 0) > 0 ? `${counts.interrupted} paused: the connection was lost` : "",
  ].filter(Boolean);
  return parts.length > 0 ? `Batch finished · ${parts.join(", ")}` : undefined;
}

/**
 * Post the batch's notification when it is over: none of its jobs runs, waits or is paused, its command has queued all
 * of them, and no command is watching or showing one of them (it shows the outcome itself; a later caller posts it
 * once that command has gone without settling it as seen). Only the first caller to find it over posts. True when this
 * call posted it.
 *
 * `seen`: the caller shows the batch's outcome itself (the settle step of an open Download History, or of a download's
 * own view): the batch is marked as told without a notification, so none comes later for what the person saw.
 */
export async function notifyBatchIfDone(
  root: string,
  id: string,
  notify: (title: string, message: string) => Promise<void>,
  now: number = Date.now(),
  o: { seen?: boolean } = {},
): Promise<boolean> {
  const dir = markDir(root, id);
  if (!dir || stillOpen(dir, now)) return false;
  const counts = await batchCounts(root, id, now);
  if (!counts || (counts.shown && !o.seen)) return false;
  const text = batchFinishedText(counts);
  try {
    if (!text) {
      // Over with nothing to say (every job of it was stopped): marked as told, so the settle step stops looking.
      if (fs.existsSync(dir)) publishJsonExclusive(path.join(dir, NOTIFIED_FILE), { schema: 1, at: now });
      return false;
    }
    // The folder goes after some days without a change; a batch that outlived it (paused that long) gets it back.
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!publishJsonExclusive(path.join(dir, NOTIFIED_FILE), { schema: 1, at: now })) return false;
  } catch {
    return false;
  }
  if (o.seen) return false;
  await notify(NOTIFY_TITLE, text);
  return true;
}

/**
 * The batches that asked for a notification and have not had it: every `batch-<id>` folder in the jobs root without
 * its `notified` mark. The settle step looks at each of them, so a batch whose last job ended without a worker, or
 * whose notification a command that showed it held back, is told once all the same.
 */
export function batchesNotYetTold(root: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory() && e.name.startsWith(BATCH_MARK_PREFIX))
    .filter((e) => !fs.existsSync(path.join(root, e.name, NOTIFIED_FILE)))
    .map((e) => e.name.slice(BATCH_MARK_PREFIX.length));
}
