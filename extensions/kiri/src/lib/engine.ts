import { getPreferenceValues, launchCommand, LaunchType } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { flush, pollConnect } from "./account";
import { withStateLock } from "./lock";
import { micInUse } from "./mic";
import { addHistory, buildSessionBody, enqueue, type HistoryEntry, newId } from "./queue";
import { playEndSound, playSound, stopSound } from "./sound";
import {
  getConnection,
  getHistory,
  getLastFinished,
  getCallPause,
  getQueue,
  getTimer,
  setCallPause,
  setHistory,
  setLastFinished,
  setPendingBreak,
  setQueue,
  setTimer,
} from "./storage";
import { formatMinutes, isDone, pauseTimer, resumeTimer, type RunningTimer, startTimer } from "./timer";

export function prefs(): Preferences {
  return getPreferenceValues<Preferences>();
}

export function defaultFocusMinutes(): number {
  const n = Number(prefs().focusMinutes);
  return Number.isFinite(n) && n > 0 ? n : 25;
}

export function breakMinutes(): number {
  const n = Number(prefs().breakMinutes);
  return Number.isFinite(n) && n > 0 ? n : 5;
}

/** Ask the menu bar command to redraw now. False when it is not turned on. */
export async function refreshMenuBar(): Promise<boolean> {
  try {
    await launchCommand({ name: "kiri-timer", type: LaunchType.Background });
    return true;
  } catch {
    return false;
  }
}

/**
 * A macOS notification, with the end sound when it is turned on. The title and message (which can
 * hold the user's task) are passed to AppleScript as arguments, never put into the script source.
 */
export async function notify(title: string, message: string, silent = false): Promise<void> {
  if (!silent && prefs().endSound) playEndSound();
  try {
    await runAppleScript(
      `on run argv
  display notification (item 1 of argv) with title (item 2 of argv)
end run`,
      [message, title],
    );
  } catch {
    // Notifications can be turned off for Raycast; the menu bar still shows the state.
  }
}

/** The timer started or resumed, but its sound could not be played. */
export class SoundError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : "The sound could not be played.");
    this.name = "SoundError";
  }
}

async function playOrThrow(key: string, timerId: string): Promise<void> {
  try {
    await playSound(key, timerId);
  } catch (err) {
    throw new SoundError(err);
  }
}

/** A focus block or break that ended and was recorded by this call. */
interface Finished {
  timer: RunningTimer;
  /** What comes next, for the notification. */
  next: string;
  /** A focus block was queued for the Kiri account. */
  queued: boolean;
}

/**
 * Under the state lock: if the stored timer has ended, record it (history, queue for Kiri, break)
 * and clear it. LocalStorage only, never the network, so it is quick. Returns null when nothing ended.
 * `offerBreak` is false when the caller is about to start something else in its place.
 */
async function finishExpiredLocked(now: number, offerBreak: boolean): Promise<Finished | null> {
  const t = await getTimer();
  if (!t || !isDone(t, now)) return null;
  await setTimer(null);
  await stopSound();
  // Recorded before but not cleared (a command stopped part way): only clear it.
  if ((await getLastFinished()) === t.id) return null;
  await setLastFinished(t.id);
  if (t.phase === "break") return { timer: t, next: "Start the next block when you are ready.", queued: false };

  const p = prefs();
  const connection = await getConnection();
  const queued = connection !== null && p.saveToKiri;
  const entry: HistoryEntry = {
    id: t.id,
    task: t.task,
    minutes: t.minutes,
    startedAt: t.startedAt,
    endedAt: t.endAt,
    sound: t.sound,
    kiri: queued ? "queued" : "local",
  };
  await setHistory(addHistory(await getHistory(), entry));
  // Only queued here; it is sent outside the lock (see tick).
  if (connection && queued) await setQueue(enqueue(await getQueue(), buildSessionBody(entry), connection.connectionId));

  let next = "";
  if (offerBreak) {
    const minutes = breakMinutes();
    if (p.autoStartBreak) {
      await startBreakLocked(minutes, now);
      next = `Your ${formatMinutes(minutes)} break has started.`;
    } else {
      await setPendingBreak({ minutes, since: now });
      next = `Take a ${formatMinutes(minutes)} break when you are ready.`;
    }
  }
  return { timer: t, next, queued };
}

async function announce(f: Finished): Promise<void> {
  const t = f.timer;
  if (t.phase === "break") {
    await notify("Break over", f.next);
    return;
  }
  const done = t.task ? `${formatMinutes(t.minutes)} on “${t.task}”.` : `${formatMinutes(t.minutes)} done.`;
  await notify("Focus block done", f.next ? `${done} ${f.next}` : done);
}

async function startBreakLocked(minutes: number, now: number): Promise<RunningTimer> {
  await stopSound();
  const t = startTimer("break", minutes, now, newId());
  await setTimer(t);
  await setPendingBreak(null);
  await setCallPause(null);
  return t;
}

/** Whether the microphone is in use, when "Pause on calls" is on. Read outside the lock: it can take a few seconds. */
async function micBusyForCalls(): Promise<boolean> {
  return prefs().pauseOnCall ? (await micInUse()) === true : false;
}

/**
 * Start a focus block, replacing whatever runs. A block that already ended is saved first.
 * Nothing on this path waits for Kiri's server: the countdown starts at once, and only the sound
 * download (when a sound is picked and not cached yet) happens after it. When the sound fails the
 * block keeps running and a SoundError is thrown for the caller to show.
 */
export async function startFocus(minutes: number, task: string, sound: string): Promise<RunningTimer> {
  const busy = await micBusyForCalls();
  const { timer, finished } = await withStateLock(async () => {
    const now = Date.now();
    const finished = await finishExpiredLocked(now, false);
    await stopSound();
    const t = startTimer("focus", minutes, now, newId(), task, sound);
    await setTimer(t);
    await setPendingBreak(null);
    // A block started during a call is left alone until the microphone is free.
    await setCallPause(busy ? { timerId: t.id, mode: "ignore" } : null);
    return { timer: t, finished };
  });
  if (finished) await announce(finished);
  try {
    if (timer.sound) await playOrThrow(timer.sound, timer.id);
  } finally {
    await refreshMenuBar();
  }
  return timer;
}

export async function startBreak(minutes: number): Promise<RunningTimer> {
  const { timer, finished } = await withStateLock(async () => {
    const now = Date.now();
    const finished = await finishExpiredLocked(now, false);
    return { timer: await startBreakLocked(minutes, now), finished };
  });
  if (finished) await announce(finished);
  await refreshMenuBar();
  return timer;
}

/**
 * Stop what runs. A focus block stopped early is not saved; one that already ended is saved, not
 * stopped. With `expectedId` (the menu bar, whose view can be a few seconds old), only that timer
 * is stopped, never a newer one. Returns the stopped timer, or null when nothing was stopped.
 */
export async function stopTimer(expectedId?: string): Promise<RunningTimer | null> {
  const { stopped, finished } = await withStateLock(async () => {
    const finished = await finishExpiredLocked(Date.now(), true);
    const t = await getTimer();
    if (!t || (expectedId && t.id !== expectedId)) return { stopped: null, finished };
    await stopSound();
    await setTimer(null);
    await setPendingBreak(null);
    await setCallPause(null);
    return { stopped: t, finished };
  });
  if (finished) await announce(finished);
  await refreshMenuBar();
  return stopped;
}

/** Pause the running timer (only `expectedId` when given). False when there was nothing to pause. */
export async function pause(expectedId?: string): Promise<boolean> {
  const paused = await withStateLock(async () => {
    const t = await getTimer();
    if (!t || t.pausedAt !== null || isDone(t, Date.now())) return false;
    if (expectedId && t.id !== expectedId) return false;
    await setTimer(pauseTimer(t, Date.now()));
    await stopSound();
    return true;
  });
  await refreshMenuBar();
  return paused;
}

/**
 * Resume the paused timer (only `expectedId` when given). False when there was nothing to resume.
 * When its sound cannot be played, the timer keeps running and a SoundError is thrown for the caller.
 */
export async function resume(expectedId?: string): Promise<boolean> {
  const busy = await micBusyForCalls();
  const next = await withStateLock(async () => {
    const t = await getTimer();
    if (!t || t.pausedAt === null) return null;
    if (expectedId && t.id !== expectedId) return null;
    const resumed = resumeTimer(t, Date.now());
    await setTimer(resumed);
    await setCallPause(busy && resumed.phase === "focus" ? { timerId: resumed.id, mode: "ignore" } : null);
    return resumed;
  });
  try {
    if (next && next.phase === "focus" && next.sound) await playOrThrow(next.sound, next.id);
  } finally {
    await refreshMenuBar();
  }
  return next !== null;
}

/**
 * Notice a block or break that has ended: record it, save it to Kiri, offer or start the break,
 * and notify. Every command calls this, the menu bar every 10 seconds. Safe to call often and from
 * several commands at once: the state lock lets exactly one of them record a given block.
 */
export async function tick(): Promise<void> {
  const finished = await withStateLock(() => finishExpiredLocked(Date.now(), true));
  if (finished) await announce(finished);
  await pauseForCall();
  // Send a block that just finished now; otherwise retry the queue at most once a minute.
  await flush(!finished?.queued);
  // A connection started in Focus History finishes here too.
  await pollConnect();
}

/** With "Pause on calls" on, pause a running focus block when an app starts using the microphone. */
async function pauseForCall(): Promise<void> {
  if (!prefs().pauseOnCall) return;
  const seen = await getTimer();
  if (!seen || seen.phase !== "focus" || seen.pausedAt !== null) return;
  const busy = await micInUse();
  if (busy === null) return;
  const paused = await withStateLock(async () => {
    const t = await getTimer();
    // Changed while the microphone was checked: leave it to the next tick.
    if (!t || t.id !== seen.id || t.pausedAt !== null || isDone(t, Date.now())) return false;
    const state = await getCallPause();
    if (state && state.timerId !== t.id) await setCallPause(null);
    if (state?.timerId === t.id && state.mode === "ignore") {
      if (!busy) await setCallPause(null);
      return false;
    }
    if (!busy) return false;
    await setTimer(pauseTimer(t, Date.now()));
    await stopSound();
    await setCallPause({ timerId: t.id, mode: "paused" });
    return true;
  });
  // No end sound: it would be heard on the call.
  if (paused)
    await notify("Paused for your call", "Your block waits. Resume it from the menu bar after the call.", true);
}

/** True when the running block was paused by Kiri for a call. */
export async function pausedForCall(t: RunningTimer | null): Promise<boolean> {
  if (!t || t.pausedAt === null) return false;
  const state = await getCallPause();
  return state?.timerId === t.id && state.mode === "paused";
}
