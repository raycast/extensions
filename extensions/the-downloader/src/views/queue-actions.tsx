import { Action, Icon, Keyboard, Toast, showToast } from "@raycast/api";
import { errorText } from "../lib/format.js";
import { pauseJob } from "../lib/jobs/client.js";
import { jobEnv, settleOnStart } from "../lib/jobs/env.js";
import { Said, pauseOutcome, resumeOne, resumeOutcome, startNowOutcome } from "../lib/jobs/queue-ops.js";
import {
  JobLists,
  pauseAllTargets,
  pauseAllText,
  pauseEverything,
  resumeAllText,
  resumeInTurn,
} from "../lib/jobs/queue-view.js";
import { refreshMenuBar } from "../lib/menu-bar-refresh.js";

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

/** Ends an animated toast with what an operation said. */
function endToast(toast: Toast, said: Said): void {
  toast.style = said.ok ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = said.title;
  toast.message = said.message;
}

/** Pause one download, as Pause Download does, with a toast that says it is pausing and then how it ended. */
export async function pauseDownload(dir: string): Promise<void> {
  if (pausing.has(dir)) return;
  pausing.add(dir);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Pausing…" });
    endToast(toast, await pauseOutcome(dir));
  } finally {
    pausing.delete(dir);
    void refreshMenuBar();
  }
}

/** Resume one paused download, as Resume Download does. */
export async function resumeDownload(dir: string): Promise<void> {
  if (resuming.has(dir)) return;
  resuming.add(dir);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Resuming…" });
    endToast(toast, await resumeOutcome(dir));
  } finally {
    resuming.delete(dir);
    void refreshMenuBar();
  }
}

/** Start a waiting download now, past the cap, as Start Now does. */
export async function startDownloadNow(dir: string): Promise<void> {
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting…" });
    endToast(toast, await startNowOutcome(dir));
  } finally {
    void refreshMenuBar();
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
    endToast(toast, pauseAllText(paused, failed));
    void refreshMenuBar();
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
    endToast(toast, resumeAllText(resumed, refused));
    void refreshMenuBar();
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
