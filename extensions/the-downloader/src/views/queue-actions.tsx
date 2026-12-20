import { Action, Icon, Keyboard, Toast, showToast } from "@raycast/api";
import { errorText } from "../lib/format.js";
import { checkYouTubeCooldown, renewReservation } from "../lib/rate-limit.js";
import {
  Job,
  jobLiveness,
  listJobs,
  pauseJob,
  queueOverlay,
  readJob,
  resumeJob,
  startQueuedNow,
} from "../lib/jobs/client.js";
import { jobEnv, settleOnStart } from "../lib/jobs/env.js";
import {
  JobLists,
  pauseAllTargets,
  pauseAllText,
  pauseEverything,
  queueText,
  resumeAllText,
  resumeInTurn,
  resumeOrRaced,
  resumeVerdict,
} from "../lib/jobs/queue-view.js";

// Pause, Resume, Start Now and their All forms, the same in Download History and in a download's own view. Each one
// says in a toast what it did, and a failure in words.

/** Pause Download and Resume Download (a job is never offered both). */
export const PAUSE_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "p" },
  Windows: { modifiers: ["ctrl", "shift"], key: "p" },
};
export const START_NOW_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "s" },
  Windows: { modifiers: ["ctrl", "shift"], key: "s" },
};
export const PAUSE_ALL_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "opt"], key: "p" },
  Windows: { modifiers: ["ctrl", "alt"], key: "p" },
};
export const RESUME_ALL_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "opt"], key: "r" },
  Windows: { modifiers: ["ctrl", "alt"], key: "r" },
};

/**
 * Pauses under way, by job folder. A pause of a worker that does not answer takes up to STOP_GRACE_MS, and a second
 * press meanwhile must not start another one (nor another toast).
 */
const pausing = new Set<string>();
const resuming = new Set<string>();
let pausingAll = false;
let resumingAll = false;

/** Pause one download, as Pause Download does, with a toast that says it is pausing and then how it ended. */
export async function pauseDownload(dir: string): Promise<void> {
  if (pausing.has(dir)) return;
  pausing.add(dir);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Pausing…" });
    try {
      const said = await pauseJob(dir);
      toast.style = Toast.Style.Success;
      if (said === "paused") {
        toast.title = "Download Paused";
        toast.message = "Its partial files are kept for the resume.";
      } else {
        toast.title = "Download Ended";
        toast.message = "It ended before it could be paused.";
      }
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't Pause Download";
      // NotPausableError's own words: "This download can't be paused."
      toast.message = errorText(error);
    }
  } finally {
    pausing.delete(dir);
  }
}

/**
 * Queue a paused job again once the YouTube cooldown allows it: its reservation is held again first (it was counted
 * when it was queued, and is counted once, at its real end), then the job resumed. A resume that another command won
 * is taken as done, one that finds the job still held is not (see `resumeOrRaced`). Undefined when resumed, or why not.
 */
async function resumeOne(job: Job): Promise<{ title: string; message: string } | undefined> {
  const verdict = await resumeVerdict(job.spec, checkYouTubeCooldown);
  if (!verdict.ok) return { title: verdict.title, message: verdict.message };
  if (job.spec.kind === "video" && job.spec.reservation) {
    await renewReservation(job.spec.reservation).catch(() => undefined);
  }
  return resumeOrRaced(
    () => resumeJob(jobEnv(), job.dir),
    async () => {
      const now = readJob(job.dir);
      return now ? jobLiveness(now) : "finished";
    },
  );
}

/** Where a job stands right after a resume: its place in the queue when it waits, nothing when it runs. */
async function placeAfterResume(dir: string): Promise<string | undefined> {
  const job = readJob(dir);
  if (!job) return undefined;
  const liveness = await jobLiveness(job);
  if (liveness !== "queued") return undefined;
  const all = await Promise.all(
    listJobs(jobEnv().jobsRoot).map(async (other) => ({ job: other, liveness: await jobLiveness(other) })),
  );
  const queue = queueOverlay(job, liveness, all);
  return queue ? queueText(queue) : undefined;
}

/** Resume one paused download, as Resume Download does. */
export async function resumeDownload(dir: string): Promise<void> {
  if (resuming.has(dir)) return;
  resuming.add(dir);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Resuming…" });
    try {
      const job = readJob(dir);
      if (!job) throw new Error("This download is gone.");
      // Settled first: a block that ended a download a moment ago starts its cooldown before this resume is judged.
      // Not as a look at the batches: this action is also in a download's own view, which shows one download, so a
      // batch found over here gets its notification (Download History's own settle marks what it lists as seen).
      const said = await resumeInTurn([job], { settle: () => settleOnStart(), resumeOne });
      const refused = said.refused[0];
      if (refused) {
        toast.style = Toast.Style.Failure;
        toast.title = refused.title;
        toast.message = refused.message;
        return;
      }
      toast.style = Toast.Style.Success;
      toast.title = "Download Resumed";
      toast.message = await placeAfterResume(dir).catch(() => undefined);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't Resume Download";
      toast.message = errorText(error);
    }
  } finally {
    resuming.delete(dir);
  }
}

/** Start a waiting download now, past the cap, as Start Now does. */
export async function startDownloadNow(dir: string): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Starting…" });
  try {
    if (await startQueuedNow(dir)) {
      toast.style = Toast.Style.Success;
      toast.title = "Download Started";
      return;
    }
    // No longer waiting: a pump started it a moment ago, or it was paused or stopped meanwhile.
    const job = readJob(dir);
    const liveness = job ? await jobLiveness(job) : "finished";
    if (liveness === "running") {
      toast.style = Toast.Style.Success;
      toast.title = "Download Started";
      return;
    }
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't Start Download";
    toast.message =
      liveness === "paused"
        ? "It is paused. Resume it instead."
        : liveness === "finished"
          ? "It is no longer in the queue."
          : "Its download could not be started.";
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't Start Download";
    toast.message = errorText(error);
  }
}

/**
 * Pause every download that can be, as the jobs folder has them now (see `pauseEverything`): the waiting ones first,
 * so that none of them starts in a slot a running one's pause frees, then the running ones all at once (each may take
 * up to STOP_GRACE_MS), then any that started meanwhile.
 */
export async function pauseAllDownloads(): Promise<void> {
  if (pausingAll) return;
  pausingAll = true;
  try {
    let toast: Toast | undefined;
    const { paused, failed } = await pauseEverything(jobEnv().jobsRoot, {
      skip: (dir) => pausing.has(dir),
      onStart: async () => {
        toast = await showToast({ style: Toast.Style.Animated, title: "Pausing Downloads…" });
      },
      pause: async (dir) => {
        pausing.add(dir);
        try {
          return await pauseJob(dir);
        } finally {
          pausing.delete(dir);
        }
      },
    });
    if (!toast) return;
    const said = pauseAllText(paused, failed);
    toast.style = said.ok ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = said.title;
    toast.message = said.message;
  } finally {
    pausingAll = false;
  }
}

/**
 * Resume every paused download, oldest first. One a YouTube cooldown holds is left paused, and the toast says how many
 * were resumed and how many were not.
 */
export async function resumeAllDownloads(lists: JobLists): Promise<void> {
  if (resumingAll) return;
  resumingAll = true;
  try {
    const targets = lists.paused.filter((j) => !resuming.has(j.job.dir));
    if (targets.length === 0) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Resuming Downloads…" });
    // Settled once for all of them first: a cooldown a block has just started holds back the YouTube ones. Not as a
    // look at the batches either (see `resumeDownload`).
    const { resumed, refused } = await resumeInTurn(targets, {
      settle: () => settleOnStart(),
      resumeOne: async (j) => {
        resuming.add(j.job.dir);
        try {
          return await resumeOne(j.job);
        } catch (error) {
          return { title: "Couldn't Resume Download", message: errorText(error) };
        } finally {
          resuming.delete(j.job.dir);
        }
      },
    });
    const said = resumeAllText(resumed, refused);
    toast.style = said.ok ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = said.title;
    toast.message = said.message;
  } finally {
    resumingAll = false;
  }
}

export function PauseDownloadAction({ dir }: { dir: string }) {
  return (
    <Action
      title="Pause Download"
      icon={Icon.Pause}
      shortcut={PAUSE_SHORTCUT}
      onAction={() => void pauseDownload(dir)}
    />
  );
}

export function ResumeDownloadAction({ dir }: { dir: string }) {
  return (
    <Action
      title="Resume Download"
      icon={Icon.Play}
      shortcut={PAUSE_SHORTCUT}
      onAction={() => void resumeDownload(dir)}
    />
  );
}

export function StartNowAction({ dir }: { dir: string }) {
  return (
    <Action
      title="Start Now"
      icon={Icon.ArrowRightCircle}
      shortcut={START_NOW_SHORTCUT}
      onAction={() => void startDownloadNow(dir)}
    />
  );
}

/** Pause All Downloads and Resume All Downloads, each only when it has something to do. */
export function AllDownloadsActions({ lists }: { lists: JobLists }) {
  const canPauseAny = pauseAllTargets(lists).length > 0;
  const canResumeAny = lists.paused.length > 0;
  if (!canPauseAny && !canResumeAny) return null;
  return (
    <>
      {canPauseAny && (
        <Action
          title="Pause All Downloads"
          icon={Icon.Pause}
          shortcut={PAUSE_ALL_SHORTCUT}
          onAction={() => void pauseAllDownloads()}
        />
      )}
      {canResumeAny && (
        <Action
          title="Resume All Downloads"
          icon={Icon.Play}
          shortcut={RESUME_ALL_SHORTCUT}
          onAction={() => void resumeAllDownloads(lists)}
        />
      )}
    </>
  );
}
