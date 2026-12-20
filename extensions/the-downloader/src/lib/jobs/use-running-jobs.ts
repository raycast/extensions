import { useEffect, useRef, useState } from "react";
import { Toast, showToast } from "@raycast/api";
import { DownloadSession, DownloadSnapshot } from "../download-session.js";
import { statusLine } from "../download-status.js";
import { errorText } from "../format.js";
import { Job, Liveness, jobLiveness, listJobs, stopJob } from "./client.js";
import { jobEnv, settleOnStart } from "./env.js";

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

/** What a poll compares: which jobs run, and how far each is. */
function fingerprint(jobs: Job[]): string {
  return JSON.stringify(jobs.map((job) => [job.dir, job.state?.snapshot]));
}

/**
 * `runningJobs` for the extension's job folder, polled every RUNNING_POLL_MS while mounted. A job that ends triggers
 * settleFinishedJobs and `onSettled`.
 */
export function useRunningJobs(onSettled?: () => void): Job[] {
  // Empty until the first poll, so nothing that depends on it flashes in and out as the view opens.
  const [jobs, setJobs] = useState<Job[]>([]);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = JSON.stringify([]);
    let running = new Set<string>();

    // One poll at a time: the next is scheduled only once this one ended, however long its process lookups took.
    const poll = async () => {
      try {
        const all = listJobs(jobEnv().jobsRoot);
        const checked = await Promise.all(all.map(async (job) => ({ job, liveness: await jobLiveness(job) })));
        if (!active) return;
        const list = runningJobs(checked);
        const now = new Set(list.map((job) => job.spec.runId));
        const ended = [...running].some((runId) => !now.has(runId));
        running = now;
        const text = fingerprint(list);
        if (text !== last) {
          last = text;
          setJobs(list);
        }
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
  }, []);

  return jobs;
}

/** Jobs whose Stop Download is under way, so a second press does not start another. */
const stopping = new Set<string>();

/**
 * Stop Download for a background job, from the history or its view. Stopping can take many seconds (a worker that
 * does not answer is waited for, then ended), so it says at once that it is stopping and reports when it is done.
 */
export async function stopRunningJob(dir: string): Promise<void> {
  if (stopping.has(dir)) return;
  stopping.add(dir);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Stopping…" });
    try {
      await stopJob(dir);
      toast.style = Toast.Style.Success;
      toast.title = "Download Stopped";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could Not Stop Download";
      toast.message = errorText(error);
    }
  } finally {
    stopping.delete(dir);
  }
}
