import { Clipboard, Toast, open, showInFinder } from "@raycast/api";
import type { DownloadSession, DownloadSnapshot, EndMode, LivePhase } from "../download-session.js";
import type { JobOutcome } from "../job-outcome.js";
import { isYouTube } from "../detect.js";
import { isYouTubeRateLimitError, recordYouTubeRateLimitHit } from "../rate-limit.js";
import type { VideoDownloadResult } from "../ytdlp.js";
import { describeJobOutcome, downloadsCounted } from "../job-outcome.js";
import { openCommand } from "../command-actions.js";
import { PausedJobError, readJob } from "./client.js";
import { pausedToastText, queueToastTitle } from "./queue-view.js";
import { finishSession } from "./settle.js";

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
 * Paint a job paused while this command waited for it (`whenPaused: "reject"`); true when `error` says so. The
 * person's own pause is no failure: the download is in Download History, and goes on from there. A job held because
 * its site is refusing downloads says that instead, as a failure, since nobody paused it.
 */
export function pausedToast(toast: Toast, error: unknown): boolean {
  if (!(error instanceof PausedJobError)) return false;
  const said = pausedToastText(error.reason);
  toast.style = said.ok ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = said.title;
  toast.message = said.message;
  toast.primaryAction = { title: "Open Download History", onAction: () => openCommand("history") };
  toast.secondaryAction = undefined;
  return true;
}

/**
 * Keep a job's toast in step with the queue: while the job waits (or is paused, for a command that waits through a
 * pause) its title says so (`Queued · 2 ahead`, with `from`, the link's host when it was not typed) and its progress
 * line is cleared; once it runs, the title and message it had before come back and the progress takes over. Call the
 * returned function with each snapshot, after whatever else paints the toast from it.
 */
export function followQueue(toast: Toast, from = ""): (s: DownloadSnapshot) => void {
  let before: { title: string; message?: string } | undefined;
  return (s) => {
    const title = queueToastTitle(s);
    if (title) {
      before ??= { title: toast.title, message: toast.message };
      toast.title = `${title}${from}`;
      toast.message = undefined;
    } else if (before) {
      toast.title = before.title;
      toast.message = before.message;
      before = undefined;
    }
  };
}

/** Sessions whose job only waited in the queue when Stop was pressed. */
const stoppedInQueue = new WeakSet<DownloadSession>();

/**
 * Note, as Stop is pressed, whether the session's job only waits in the queue. Asked then and not at the end: by the
 * time the stop's result comes, the last snapshot no longer says where the job stood.
 */
export function noteStop(session: DownloadSession): void {
  if (session.getSnapshot().queue?.state === "queued") stoppedInQueue.add(session);
}

/** A job stopped while it only waited in the queue: its toast and view say it was taken out of it, not cancelled. */
export function removedFromQueue(session: DownloadSession, error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError" && stoppedInQueue.has(session);
}

/**
 * A recording's two stops: `cancel` discards it (Discard Recording, Cancel Waiting), `finish` saves it (Stop and
 * Save). Two signals, not one with a reason, so a discard can still follow a Stop and Save that is saving.
 */
export function recordingStops(): { cancel: AbortSignal; finish: AbortSignal; stop: (mode: EndMode) => void } {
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
export function recordingToastActions(toast: Toast, phase: LivePhase | undefined, stop: (mode: EndMode) => void) {
  toast.primaryAction =
    phase === "waiting"
      ? { title: "Cancel Waiting", onAction: () => stop("cancel") }
      : phase === "finishing"
        ? undefined
        : { title: "Stop and Save", onAction: () => stop("finish") };
  toast.secondaryAction = undefined;
}

/**
 * A recording asked to stop and save, as its toast and view show it until the worker says so itself: being saved.
 * The worker takes a second or more to answer (longer while a from-start recording is merged), and until then its
 * snapshots still say it records. A wait is left as it is: it has nothing to save, and is only ever cancelled.
 */
export function savingSnapshot(s: DownloadSnapshot): DownloadSnapshot {
  if (s.status !== "running" || s.live?.phase !== "recording") return s;
  return { ...s, stage: "process", live: { ...s.live, phase: "finishing" } };
}

/**
 * A command's recording: its two stops (`recordingStops`), the toast's action kept in step with the phase, and the
 * worker's snapshots handed to `adopt`. Stop and Save shows at once that the recording is being saved, on the toast
 * and in the view, as Download History does, unless a discard came first (that one is what happens).
 */
export function recordingControls(o: {
  toast: Toast;
  phase: LivePhase;
  snapshot: () => DownloadSnapshot;
  adopt: (s: DownloadSnapshot) => void;
}): {
  cancel: AbortSignal;
  finish: AbortSignal;
  stop: (mode: EndMode) => void;
  onSnapshot: (s: DownloadSnapshot) => void;
} {
  const stops = recordingStops();
  let phase = o.phase;
  let saving = false;
  const onSnapshot = (raw: DownloadSnapshot) => {
    const s = saving ? savingSnapshot(raw) : raw;
    o.adopt(s);
    // A wait that turned into a recording stops with Stop and Save now; one being saved, not at all.
    const now = s.live?.phase ?? phase;
    if (now !== phase) recordingToastActions(o.toast, (phase = now), stop);
  };
  const stop = (mode: EndMode) => {
    if (mode === "finish" && phase === "recording" && !stops.cancel.aborted && !saving) {
      saving = true;
      onSnapshot(o.snapshot());
    }
    stops.stop(mode);
  };
  recordingToastActions(o.toast, phase, stop);
  return { cancel: stops.cancel, finish: stops.finish, stop, onSnapshot };
}

/**
 * How a recording's job ended, in the words its history entry and notification use, with the YouTube cooldown its
 * block started (and starting it), and how many downloads it counts against the hour (`downloadsCounted`, as the
 * settle step counts it). Undefined when the job's result can't be read.
 */
export async function recordingOutcome(
  dir: string,
  cookiesFromBrowser?: string,
): Promise<{ outcome: JobOutcome; finishedAt: number; counted: number } | undefined> {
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
  return {
    outcome: describeJobOutcome(spec, result, notice),
    finishedAt: result.finishedAt,
    counted: downloadsCounted(spec, result),
  };
}

/**
 * A recording another command settled first (`SettledElsewhereError`, with `settledOutcome`'s answer): its toast and
 * view end in the words its own command would have used (`Recording Saved`, `Recording Kept`, `Cancelled`), not a
 * download's. False for anything but a recording with a readable outcome, which the caller words as before.
 */
export function paintRecordingSettledElsewhere(
  toast: Toast,
  session: DownloadSession,
  elsewhere: { outcome: JobOutcome; finishedAt: number } | undefined,
): boolean {
  const snapshot = session.getSnapshot();
  if (!elsewhere || !snapshot.live) return false;
  paintRecordingOutcome(toast, elsewhere.outcome, snapshot.folder);
  finishSession(session, elsewhere.outcome, elsewhere.finishedAt);
  return true;
}

/** Paint a recording's end on its toast: the saved file, the files kept, a failure to copy, or a cancel. */
export function paintRecordingOutcome(toast: Toast, outcome: JobOutcome, folder: string): void {
  const { status, title, message, filePath, list, kept } = outcome;
  toast.style = status === "done" ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = title;
  toast.message = message;
  toast.secondaryAction = undefined;
  if (status === "done") {
    toast.primaryAction = {
      title: "Open Folder",
      onAction: () => (filePath ? showInFinder(filePath) : open(list?.folder ?? folder)),
    };
    if (filePath) toast.secondaryAction = { title: "Open File", onAction: () => open(filePath) };
  } else if (status === "cancelled") {
    toast.primaryAction = list ? { title: "Open Folder", onAction: () => open(list.folder) } : undefined;
  } else if (kept) {
    // Shown in Finder, not opened by folder: a part's file is in a hidden one.
    toast.primaryAction = { title: "Open Folder", onAction: () => showInFinder(kept) };
  } else {
    toast.primaryAction = message ? { title: "Copy Error", onAction: () => Clipboard.copy(message) } : undefined;
  }
}
