import { useEffect, useRef, useState } from "react";
import { Toast, showToast } from "@raycast/api";
import { DownloadSession, DownloadSnapshot } from "../download-session.js";
import { statusLine } from "../download-status.js";
import { errorText } from "../format.js";
import { errorSummary } from "../run.js";
import { Job, Liveness, jobLiveness, listJobs, stopJob } from "./client.js";
import { jobEnv, settleOnStart } from "./env.js";
import type { JobResult } from "./files.js";

// The background downloads still running, for the views that show them: Download History lists them, the Download
// form says how many there are.

export const RUNNING_POLL_MS = 1000;

/** The jobs still running, oldest first. Pure: takes the jobs and their liveness. */
export function runningJobs(jobs: { job: Job; liveness: Liveness }[]): Job[] {
  return jobs
    .filter((j) => j.liveness === "running")
    .map((j) => j.job)
    .sort((a, b) => a.spec.createdAt - b.spec.createdAt || (a.spec.runId < b.spec.runId ? -1 : 1));
}

/** What a running job's row says: "4 of 12 · Downloading 61%", "Finishing…". */
export function runningSubtitle(snapshot: DownloadSnapshot): string {
  return statusLine(snapshot).text;
}

/** A job's latest progress; a job whose worker has not written any yet is still preparing. */
export function jobSnapshot(job: Job): DownloadSnapshot {
  return job.state?.snapshot ?? new DownloadSession(job.spec.init, job.spec.createdAt).getSnapshot();
}

/** What a view follows: every job's progress (`full`), or only how many jobs run (`count`). */
export type RunningMode = "full" | "count";

/**
 * Whether a poll that found `next` after `prev` changes what the view shows. `count` ignores progress, so a view that
 * shows only the number of running downloads does not render again every second while one runs.
 */
export function runningChanged(prev: Job[], next: Job[], mode: RunningMode): boolean {
  if (mode === "count") return prev.length !== next.length;
  const fingerprint = (jobs: Job[]) => JSON.stringify(jobs.map((job) => [job.dir, job.state?.snapshot]));
  return fingerprint(prev) !== fingerprint(next);
}

/** The one poll behind useRunningJobs and useRunningJobCount. */
function usePolledRunningJobs(mode: RunningMode, onSettled?: () => void): Job[] {
  // Empty until the first poll, so nothing that depends on it flashes in and out as the view opens.
  const [jobs, setJobs] = useState<Job[]>([]);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: Job[] = [];

    // One poll at a time: the next is scheduled only once this one ended, however long its process lookups took.
    const poll = async () => {
      try {
        const all = listJobs(jobEnv().jobsRoot);
        const checked = await Promise.all(all.map(async (job) => ({ job, liveness: await jobLiveness(job) })));
        if (!active) return;
        const list = runningJobs(checked);
        const now = new Set(list.map((job) => job.spec.runId));
        const ended = last.some((job) => !now.has(job.spec.runId));
        const changed = runningChanged(last, list, mode);
        last = list;
        if (changed) setJobs(list);
        if (ended) {
          // Recorded in the history (unless the command watching it does that), then shown there.
          await settleOnStart();
          if (active) settledRef.current?.();
        }
      } catch {
        /* the last list stays until a poll works */
      } finally {
        if (active) timer = setTimeout(poll, RUNNING_POLL_MS);
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [mode]);

  return jobs;
}

/**
 * `runningJobs` for the extension's job folder, polled every RUNNING_POLL_MS while mounted. A job that ends triggers
 * settleFinishedJobs and `onSettled`.
 */
export function useRunningJobs(onSettled?: () => void): Job[] {
  return usePolledRunningJobs("full", onSettled);
}

/** How many background downloads run; renders again only when that number changes, not on their progress. */
export function useRunningJobCount(): number {
  return usePolledRunningJobs("count").length;
}

/** What the Stop Download toast ends with, from the result the stopped job reports. */
export function stopToast(result: JobResult): { style: Toast.Style; title: string; message?: string } {
  const { outcome } = result;
  // It ended on its own before the stop reached it.
  if (outcome.ok) return { style: Toast.Style.Success, title: "Download Finished" };
  // InterruptedError is the stop too: a worker that did not answer was ended, and its job settled as interrupted.
  if (outcome.error.name === "AbortError" || outcome.error.name === "InterruptedError") {
    return { style: Toast.Style.Success, title: "Download Stopped" };
  }
  return { style: Toast.Style.Failure, title: "Download Failed", message: errorSummary(outcome.error.message) };
}

/** Jobs whose Stop Download is under way, so a second press does not start another. */
const stopping = new Set<string>();

/**
 * Stop Download for a background job, from the history or its view. Stopping can take many seconds (a worker that
 * does not answer is waited for, then ended), so it says at once that it is stopping and reports how the job ended.
 */
export async function stopRunningJob(dir: string): Promise<void> {
  if (stopping.has(dir)) return;
  stopping.add(dir);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Stopping…" });
    try {
      const final = stopToast(await stopJob(dir));
      toast.style = final.style;
      toast.title = final.title;
      toast.message = final.message;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could Not Stop Download";
      toast.message = errorText(error);
    }
  } finally {
    stopping.delete(dir);
  }
}
