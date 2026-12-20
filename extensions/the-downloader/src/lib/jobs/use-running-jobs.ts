import { useEffect, useRef, useState } from "react";
import { Toast, showToast } from "@raycast/api";
import { DownloadSnapshot, StopMode, recordedText } from "../download-session.js";
import { statusLine } from "../download-status.js";
import { errorText, formatScheduled, formatSpeed } from "../format.js";
import { describeJobOutcome } from "../job-outcome.js";
import { errorSummary } from "../run.js";
import { Job, Liveness, jobLiveness, jobSnapshot, listJobs, readJob, stopJob, stopModeOf } from "./client.js";
import { jobEnv, settleOnStart } from "./env.js";
import { type JobResult, type JobSpec, isLiveSpec } from "./files.js";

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

export { jobSnapshot };

/**
 * A running job's row in Download History. A download: its title, its status ("Downloading 61%") and its speed. A
 * recording leads its title with what it does (`Recording · Title`, `Waiting · Title`, `Saving · Title`), and its
 * accessory says what it has recorded (`1:23:45 · 512 MB`) or when the stream is scheduled to start.
 */
export function runningRow(
  snapshot: DownloadSnapshot,
  fallbackTitle: string,
): { title: string; subtitle?: string; accessory?: string } {
  const title = snapshot.title ?? fallbackTitle;
  const { live } = snapshot;
  if (!live) {
    return {
      title,
      subtitle: runningSubtitle(snapshot),
      accessory: snapshot.speed !== undefined ? formatSpeed(snapshot.speed) : undefined,
    };
  }
  switch (live.phase) {
    case "waiting":
      return {
        title: `Waiting · ${title}`,
        accessory: snapshot.meta?.startsAt ? formatScheduled(snapshot.meta.startsAt) : undefined,
      };
    case "finishing":
      return { title: `Saving · ${title}`, accessory: "Saving the recording…" };
    default:
      return snapshot.stage === "prepare"
        ? { title: `Recording · ${title}`, accessory: "Preparing…" }
        : { title: `Recording · ${title}`, accessory: recordedText(snapshot) };
  }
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

/**
 * What the Stop Download toast ends with, from the result the stopped job reports. A recording's says what its
 * outcome says (`Recording Saved`, `Recording Kept`, `Cancelled`), in the words the history gets.
 */
export function stopToast(result: JobResult, spec?: JobSpec): { style: Toast.Style; title: string; message?: string } {
  if (spec && isLiveSpec(spec)) {
    const said = describeJobOutcome(spec, result);
    return {
      style: said.status === "failed" ? Toast.Style.Failure : Toast.Style.Success,
      title: said.title,
      message: said.message,
    };
  }
  const { outcome } = result;
  // It ended on its own before the stop reached it.
  if (outcome.ok) return { style: Toast.Style.Success, title: "Download Finished" };
  // InterruptedError is the stop too: a worker that did not answer was ended, and its job settled as interrupted.
  if (outcome.error.name === "AbortError" || outcome.error.name === "InterruptedError") {
    return { style: Toast.Style.Success, title: "Download Stopped" };
  }
  return { style: Toast.Style.Failure, title: "Download Failed", message: errorSummary(outcome.error.message) };
}

/** Stops under way, by job and mode, so a second press does not start another. */
const stopping = new Set<string>();

/** What a stop says while it runs: a recording's Stop and Save saves, its Discard discards, a wait is cancelled. */
function stoppingTitle(spec: JobSpec | undefined, snapshot: DownloadSnapshot | undefined, mode: StopMode): string {
  if (!spec || !isLiveSpec(spec)) return "Stopping…";
  if (snapshot?.live?.phase === "waiting") return "Cancelling…";
  return mode === "finish" ? "Saving the Recording…" : "Discarding the Recording…";
}

/**
 * Stop a background job, from the history or its view: Stop Download and Discard Recording are a `cancel`, a
 * recording's Stop and Save a `finish`. Stopping can take many seconds (a worker that does not answer is waited for,
 * then ended; a recording is converted), so it says at once that it is stopping and reports how the job ended. A
 * Discard Recording still goes through while a Stop and Save of the same job is saving.
 */
export async function stopRunningJob(dir: string, requested: StopMode = "cancel"): Promise<void> {
  // Nothing is saved once a discard is under way, from here or from another command (the worker keeps a cancel over
  // a later finish): a Stop and Save then is that discard, and says so, or adds nothing to the discard's own toast.
  const mode: StopMode =
    requested === "finish" && (stopping.has(`cancel:${dir}`) || stopModeOf(dir) === "cancel") ? "cancel" : requested;
  const key = `${mode}:${dir}`;
  if (stopping.has(key)) return;
  stopping.add(key);
  try {
    const job = readJob(dir);
    const live = job ? isLiveSpec(job.spec) : false;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: stoppingTitle(job?.spec, job ? jobSnapshot(job) : undefined, mode),
    });
    try {
      const final = stopToast(await stopJob(dir, { mode }), job?.spec);
      toast.style = final.style;
      toast.title = final.title;
      toast.message = final.message;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = live ? "Could Not Stop Recording" : "Could Not Stop Download";
      toast.message = errorText(error);
    }
  } finally {
    stopping.delete(key);
  }
}
