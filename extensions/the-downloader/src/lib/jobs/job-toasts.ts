import { Clipboard, Toast, open, showInFinder } from "@raycast/api";
import type { DownloadSession, DownloadSnapshot, LivePhase, StopMode } from "../download-session.js";
import type { JobOutcome } from "../job-outcome.js";
import { isYouTube } from "../detect.js";
import { isYouTubeRateLimitError, recordYouTubeRateLimitHit } from "../rate-limit.js";
import type { VideoDownloadResult } from "../ytdlp.js";
import { describeJobOutcome, downloadsCounted } from "../job-outcome.js";
import { readJob } from "./client.js";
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
  stop: (mode: StopMode) => void;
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
  const stop = (mode: StopMode) => {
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
