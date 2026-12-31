import fs from "node:fs";
import path from "node:path";
import { JobEnv, jobLiveness, listJobs, pumpQueue } from "./client.js";
import { VIEW_FILE, WATCH_FRESH_MS } from "./files.js";
import { JobLists, endedSince, listJobsForView, listedIds, listsChanged } from "./queue-view.js";

// The poll behind Download History's list and the Download form's count, without React, so it can be run against real
// job folders in tests. use-running-jobs.ts runs it every second while a view is mounted.

/** What a view follows: every job's progress (`full`, Download History), or only how many jobs run (`count`). */
export type RunningMode = "full" | "count";

export const EMPTY_LISTS: JobLists = { running: [], queued: [], paused: [] };

/**
 * How often a view that shows the jobs keeps their viewing files fresh, besides after every poll: half the freshness
 * window, as `watchJob` does, so a poll slowed by process lookups never lets one go stale.
 */
export const VIEW_REFRESH_MS = WATCH_FRESH_MS / 2;

/**
 * Mark each job folder as shown by a view now (its `viewing` file, as a download's own view keeps it). Cheap: one
 * utimes per job, a file made only the first time. Never throws: a folder removed meanwhile is skipped.
 */
export function markViewed(dirs: Iterable<string>, now: Date = new Date()): void {
  for (const dir of dirs) {
    const file = path.join(dir, VIEW_FILE);
    try {
      fs.utimesSync(file, now, now);
    } catch {
      try {
        // Not there yet. Made in a folder that exists only: a job removed since is not brought back as an empty folder.
        fs.closeSync(fs.openSync(file, "a", 0o600));
      } catch {
        /* the job is gone, or its folder refuses the write: a notification may then come, the safe side */
      }
    }
  }
}

function listedDirs(lists: JobLists): string[] {
  return [...lists.running, ...lists.queued, ...lists.paused].map((j) => j.job.dir);
}

export type JobPoller = {
  /** One look at the jobs; `onLists` with what changed, then `settle` when one listed before ended. */
  poll: (o: { active: () => boolean; onLists: (lists: JobLists) => void; onSettled?: () => void }) => Promise<void>;
  /** In `full` mode, touch the viewing file of every job the last poll listed (see VIEW_REFRESH_MS). */
  keepViewed: () => void;
};

/**
 * The poll of a view. It moves the queue while a job waits (an open view is one of the things that keeps it moving,
 * in case the worker that would have started the next job was killed), and a job that ends triggers `settle`.
 *
 * In `full` mode (Download History) every job listed is marked as viewed, so that a job the person sees end there
 * (Remove from Queue, Stop on a paused one, or one that finishes) still reads as shown for the freshness window: every
 * other settle (the menu bar's, a worker's) then holds back the batch's notification, and the worker its own, and this
 * view's settle, which runs with `viewing` as soon as it sees the job gone, marks the batch as told. The Download form's
 * count (`count`) shows no job, and marks none.
 */
export function createJobPoller(
  mode: RunningMode,
  deps: { env: () => JobEnv; settle: (o: { viewing: boolean }) => Promise<void> },
): JobPoller {
  const viewing = mode === "full";
  let last: JobLists = EMPTY_LISTS;

  const look = async (env: JobEnv) => {
    const checked = await Promise.all(
      listJobs(env.jobsRoot).map(async (job) => ({ job, liveness: await jobLiveness(job) })),
    );
    return listJobsForView(checked, { shown: listedIds(last) });
  };

  const keepViewed = () => {
    if (viewing) markViewed(listedDirs(last));
  };

  const poll: JobPoller["poll"] = async (o) => {
    const env = deps.env();
    let lists = await look(env);
    if (lists.queued.length > 0 && (await pumpQueue(env)).length > 0) lists = await look(env);
    if (!o.active()) return;
    const ended = endedSince(last, lists);
    const changed = listsChanged(last, lists, mode);
    last = lists;
    // The jobs listed now, at once: a job that has just appeared is shown from this moment.
    keepViewed();
    if (changed) o.onLists(lists);
    if (ended) {
      // Recorded in the history (unless the command watching it does that), then shown there. Download History
      // (`full`) shows what ended, and its batch; the Download form's count does not.
      await deps.settle({ viewing });
      if (o.active()) o.onSettled?.();
    }
  };

  return { poll, keepViewed };
}
