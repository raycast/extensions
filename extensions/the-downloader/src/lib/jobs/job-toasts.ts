import { Clipboard, Toast, open, showInFinder } from "@raycast/api";
import type { LivePhase, StopMode } from "../download-session.js";
import type { JobOutcome } from "../job-outcome.js";
import { isYouTube } from "../detect.js";
import { isYouTubeRateLimitError, recordYouTubeRateLimitHit } from "../rate-limit.js";
import type { VideoDownloadResult } from "../ytdlp.js";
import { describeJobOutcome } from "../job-outcome.js";
import { readJob } from "./client.js";

// Toasts the commands share for their background jobs. Raycast-bound: nothing the worker reaches may import this.

/** Paint a job whose worker died before it finished; true when `error` says it did. Nothing to retry from here. */
export function interruptedToast(toast: Toast, error: unknown): boolean {
  if (!(error instanceof Error && error.name === "InterruptedError")) return false;
  toast.style = Toast.Style.Failure;
  toast.title = "Download Interrupted";
  toast.message = error.message;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;
  return true;
}

/**
 * A recording's two stops: `cancel` discards it (Discard Recording, Cancel Waiting), `finish` saves it (Stop and
 * Save). Two signals, not one with a reason, so a discard can still follow a Stop and Save that is saving.
 */
export function recordingStops(): { cancel: AbortSignal; finish: AbortSignal; stop: (mode: StopMode) => void } {
  const cancel = new AbortController();
  const finish = new AbortController();
  return {
    cancel: cancel.signal,
    finish: finish.signal,
    stop: (mode) => (mode === "finish" ? finish : cancel).abort(),
  };
}

/**
 * A running recording's toast action for its phase: Stop and Save while it records, Cancel Waiting while it waits.
 * None while it is being saved, and never Discard Recording: a toast can't ask first, so that one is in the
 * recording's view and in Download History.
 */
export function recordingToastActions(toast: Toast, phase: LivePhase | undefined, stop: (mode: StopMode) => void) {
  toast.primaryAction =
    phase === "waiting"
      ? { title: "Cancel Waiting", onAction: () => stop("cancel") }
      : phase === "finishing"
        ? undefined
        : { title: "Stop and Save", onAction: () => stop("finish") };
  toast.secondaryAction = undefined;
}

/**
 * How a recording's job ended, in the words its history entry and notification use, with the YouTube cooldown its
 * block started (and starting it). Undefined when the job's result can't be read.
 */
export async function recordingOutcome(
  dir: string,
  cookiesFromBrowser?: string,
): Promise<{ outcome: JobOutcome; finishedAt: number } | undefined> {
  const job = readJob(dir);
  if (!job?.result) return undefined;
  const { spec, result } = job;
  const failure = result.outcome.ok
    ? (result.outcome.value as VideoDownloadResult).failure
    : result.outcome.error.message;
  const notice =
    failure && isYouTube(spec.init.url) && isYouTubeRateLimitError(failure)
      ? await recordYouTubeRateLimitHit({ url: spec.init.url, cookiesFromBrowser, error: failure })
      : undefined;
  return { outcome: describeJobOutcome(spec, result, notice), finishedAt: result.finishedAt };
}

/** Paint a recording's end on its toast: the saved file, the files kept, a failure to copy, or a cancel. */
export function paintRecordingOutcome(toast: Toast, outcome: JobOutcome, folder: string): void {
  const { status, title, message, filePath } = outcome;
  toast.style = status === "done" ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = title;
  toast.message = message;
  toast.secondaryAction = undefined;
  if (status === "done") {
    toast.primaryAction = {
      title: "Open Folder",
      onAction: () => (filePath ? showInFinder(filePath) : open(folder)),
    };
    if (filePath) toast.secondaryAction = { title: "Open File", onAction: () => open(filePath) };
  } else if (status === "cancelled") {
    toast.primaryAction = undefined;
  } else if (title === "Recording Kept") {
    toast.primaryAction = { title: "Open Folder", onAction: () => open(folder) };
  } else {
    toast.primaryAction = message ? { title: "Copy Error", onAction: () => Clipboard.copy(message) } : undefined;
  }
}
