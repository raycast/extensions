import fs from "node:fs";
import path from "node:path";
import { describeJobOutcome } from "../job-outcome.js";
import { VIEW_FILE, WATCH_FILE, WATCH_FRESH_MS, ageMs, publishJsonExclusive, writeJsonAtomic } from "./files.js";
import { jobLiveness, listJobs } from "./client.js";

// The one notification a batch of links gets (Download Links), when its last job ends. Its jobs are told not to notify
// one by one; whoever sees the batch over first (a worker that ends a job of it, or the command that queued it) posts
// it, and only one does. Worker-safe: nothing here reaches Raycast or React.

/**
 * In the jobs root, one folder per batch that asked for a notification: `batch-<id>`. It is no job (it has no job.json),
 * so the settle step removes it once it has not changed for as long as settled jobs are kept; nothing piles up.
 */
const BATCH_MARK_PREFIX = "batch-";
/** In the batch's folder while its command is still queueing it: its last job may not exist yet. */
const OPEN_FILE = "open";
/** Made exclusively by whoever posts the notification, so two jobs ending at once post one. */
const NOTIFIED_FILE = "notified";
/** An `open` mark older than this was left by a command that ended half way through queueing. */
export const BATCH_OPEN_STALE_MS = 10 * 60_000;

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

/** How a batch's jobs ended; undefined while one of them still runs, waits or is paused. */
export async function batchCounts(
  root: string,
  id: string,
  now: number = Date.now(),
): Promise<{ saved: number; failed: number; shown: boolean } | undefined> {
  let saved = 0;
  let failed = 0;
  let shown = false;
  const fresh = (dir: string, file: string) => {
    const age = ageMs(path.join(dir, file), now);
    return age !== undefined && age <= WATCH_FRESH_MS;
  };
  for (const job of listJobs(root)) {
    if (job.spec.batch?.id !== id) continue;
    const liveness = await jobLiveness(job, now);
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
  return { saved, failed, shown };
}

/** `Batch finished · 9 saved, 1 failed`, naming only what is there; undefined when nothing was saved or failed. */
export function batchFinishedText(counts: { saved: number; failed: number }): string | undefined {
  const parts = [
    counts.saved > 0 ? `${counts.saved} saved` : "",
    counts.failed > 0 ? `${counts.failed} failed` : "",
  ].filter(Boolean);
  return parts.length > 0 ? `Batch finished · ${parts.join(", ")}` : undefined;
}

/**
 * Post the batch's notification when it is over: none of its jobs runs, waits or is paused, its command has queued all
 * of them, and no command is watching or showing one of them (it shows the outcome itself). Only the first caller to
 * find it over posts. True when this call posted it.
 */
export async function notifyBatchIfDone(
  root: string,
  id: string,
  notify: (title: string, message: string) => Promise<void>,
  now: number = Date.now(),
): Promise<boolean> {
  const dir = markDir(root, id);
  if (!dir || stillOpen(dir, now)) return false;
  const counts = await batchCounts(root, id, now);
  if (!counts || counts.shown) return false;
  const text = batchFinishedText(counts);
  if (!text) return false;
  try {
    // The folder goes after some days without a change; a batch that outlived it (paused that long) gets it back.
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!publishJsonExclusive(path.join(dir, NOTIFIED_FILE), { schema: 1, at: now })) return false;
  } catch {
    return false;
  }
  await notify(NOTIFY_TITLE, text);
  return true;
}
