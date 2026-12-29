import { getPreferenceValues } from "@raycast/api";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { BreakScreenStyle, buildScreen, StyleChanges } from "./break-screen";
import { formatDuration, formatRemaining } from "./duration";
import { launchOverlay } from "./overlay";
import {
  loadBreakScreenStyle,
  loadState,
  loadTimeouts,
  resultsDir,
  saveBreakScreenStyle,
  saveState,
  saveTimeouts,
  takeBreakResults,
  withLock,
} from "./storage";
import { getLastSleep, getSystemIdleSeconds, isProcessAlive, killProcessGroup, showNotification } from "./system";
import { BreakResult, RuntimeState, Timeout, TimeoutRuntime } from "./types";

/** The background scheduler runs once a minute; breaks due within this window are started with a delay. */
const LOOKAHEAD_MS = 75_000;
/** "Break is coming" notifications are sent roughly this long before a break. */
const NOTIFY_AHEAD_MS = 60_000;

export const PAUSED_INDEFINITELY = -1;

export interface Snapshot {
  timeouts: Timeout[];
  state: RuntimeState;
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------------------------------

function parseClockTime(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return hours * 60 + minutes;
}

export function isValidClockTime(value: string | undefined): boolean {
  return !value || parseClockTime(value) !== undefined;
}

/** Whether a timeout is inside its active days and hours at `date`. */
export function isWithinSchedule(timeout: Timeout, date: Date): boolean {
  if (timeout.activeDays.length > 0 && !timeout.activeDays.includes(date.getDay())) return false;

  const from = parseClockTime(timeout.activeFrom);
  const until = parseClockTime(timeout.activeUntil);
  if (from === undefined && until === undefined) return true;

  const minutes = date.getHours() * 60 + date.getMinutes();
  const start = from ?? 0;
  const end = until ?? 24 * 60;
  // Windows like 22:00 - 06:00 wrap around midnight.
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export function isPaused(state: RuntimeState, now = Date.now()): boolean {
  return state.pausedUntil !== undefined && (state.pausedUntil === PAUSED_INDEFINITELY || state.pausedUntil > now);
}

function freshRuntime(timeout: Timeout, now: number): TimeoutRuntime {
  return { nextBreakAt: now + timeout.intervalSeconds * 1000, snoozeCount: 0 };
}

function resetRuntime(state: RuntimeState, timeout: Timeout, now: number) {
  const previous = state.timeouts[timeout.id];
  state.timeouts[timeout.id] = { ...freshRuntime(timeout, now), lastBreakAt: previous?.lastBreakAt };
}

function applyResult(timeouts: Timeout[], state: RuntimeState, result: BreakResult) {
  const active = state.activeBreak;
  if (!active || active.id !== result.breakId) return;
  state.activeBreak = undefined;

  const timeout = timeouts.find((t) => t.id === active.timeoutId);
  const runtime = state.timeouts[active.timeoutId];
  if (!timeout || !runtime) return;

  runtime.notifiedFor = undefined;
  switch (result.action) {
    case "snoozed":
      runtime.nextBreakAt = result.at + timeout.snoozeSeconds * 1000;
      runtime.snoozeCount += 1;
      break;
    case "skipped":
      runtime.nextBreakAt = result.at + timeout.intervalSeconds * 1000;
      runtime.snoozeCount = 0;
      break;
    case "completed":
      runtime.nextBreakAt = result.at + timeout.intervalSeconds * 1000;
      runtime.snoozeCount = 0;
      runtime.lastBreakAt = result.at;
      // A completed break also counts for every timeout with an equal or shorter break,
      // e.g. a 5 minute stretch break makes the 20 second eye break due again only after its full interval.
      for (const other of timeouts) {
        if (other.id === timeout.id || other.breakSeconds > timeout.breakSeconds) continue;
        const otherRuntime = state.timeouts[other.id];
        if (!otherRuntime) continue;
        otherRuntime.nextBreakAt = Math.max(otherRuntime.nextBreakAt, result.at + other.intervalSeconds * 1000);
        otherRuntime.snoozeCount = 0;
        otherRuntime.lastBreakAt = result.at;
        otherRuntime.notifiedFor = undefined;
      }
      break;
  }
}

/**
 * Brings the runtime state up to date: picks up what the user did on the break screen, notices overlays that are
 * gone, ends expired pauses and handles active days / hours. Does not start breaks.
 */
function reconcile(timeouts: Timeout[], state: RuntimeState, now: number) {
  // Runtime entries for new / removed timeouts.
  for (const timeout of timeouts) {
    if (!state.timeouts[timeout.id]) state.timeouts[timeout.id] = freshRuntime(timeout, now);
  }

  // Sleep counts as a break. Handled here rather than only in the scheduler: macOS often runs Raycast's background
  // commands late after waking, and the menu bar and widgets should not show an expired countdown until then.
  handleSleep(timeouts, state, now);
  for (const id of Object.keys(state.timeouts)) {
    if (!timeouts.some((t) => t.id === id)) delete state.timeouts[id];
  }

  // Results reported by the overlay.
  for (const result of takeBreakResults().sort((a, b) => a.at - b.at)) {
    applyResult(timeouts, state, result);
  }

  // An overlay that disappeared without reporting back (killed by the watchdog or crashed).
  if (state.activeBreak && !isProcessAlive(state.activeBreak.pid)) {
    applyResult(timeouts, state, {
      breakId: state.activeBreak.id,
      action: "completed",
      at: Math.min(now, state.activeBreak.endsAt),
    });
  }
  if (state.activeBreak && !timeouts.some((t) => t.id === state.activeBreak?.timeoutId)) {
    killProcessGroup(state.activeBreak.pid);
    state.activeBreak = undefined;
  }

  // A break screen that is queued (it waits up to a minute before it appears) but should no longer appear.
  const pending = state.activeBreak;
  if (pending && pending.startsAt > now) {
    const timeout = timeouts.find((t) => t.id === pending.timeoutId);
    if (!timeout || !timeout.enabled || !isWithinSchedule(timeout, new Date(pending.startsAt))) cancelBreak(state);
  }

  // Expired pause: start fresh.
  if (state.pausedUntil !== undefined && !isPaused(state, now)) {
    state.pausedUntil = undefined;
    for (const timeout of timeouts) resetRuntime(state, timeout, now);
  }

  // Active days / hours: the interval starts counting when the timeout becomes active.
  const date = new Date(now);
  for (const timeout of timeouts) {
    const runtime = state.timeouts[timeout.id];
    const inside = isWithinSchedule(timeout, date);
    if (!inside) {
      runtime.outsideSchedule = true;
    } else if (runtime.outsideSchedule) {
      resetRuntime(state, timeout, now);
    }
  }
}

function awayThresholdSeconds(prefs: Preferences): number | undefined {
  if (!prefs.resetWhenIdle) return undefined;
  return (Number(prefs.idleResetMinutes) || 5) * 60;
}

/**
 * Counts the Mac's last sleep as a natural break, once per wake. Uses the kernel's sleep and wake times, so a
 * scheduler run that is merely late is never mistaken for sleep.
 */
function handleSleep(timeouts: Timeout[], state: RuntimeState, now: number) {
  const sleep = getLastSleep();
  if (!sleep || sleep.wokeAt > now) return;
  if (state.lastWakeHandledAt !== undefined && sleep.wokeAt <= state.lastWakeHandledAt) return;

  // The first time, only remember the current wake: it may be from long before the extension was running.
  const firstSeen = state.lastWakeHandledAt === undefined;
  state.lastWakeHandledAt = sleep.wokeAt;
  if (firstSeen) return;

  const threshold = awayThresholdSeconds(getPreferenceValues<Preferences>());
  const sleptSeconds = (sleep.wokeAt - sleep.sleptAt) / 1000;
  if (threshold === undefined || sleptSeconds < threshold) return;

  // A break screen that was queued or showing when the Mac went to sleep is replaced by the sleep itself;
  // otherwise it would pop up right after waking.
  if (state.activeBreak && state.activeBreak.startsAt < sleep.wokeAt) cancelBreak(state);

  for (const timeout of timeouts) {
    if (sleptSeconds >= timeout.breakSeconds) resetRuntime(state, timeout, sleep.wokeAt);
  }
}

/** Treats a long time without keyboard or mouse input as a natural break. */
function handleIdleTime(timeouts: Timeout[], state: RuntimeState, now: number, prefs: Preferences) {
  const threshold = awayThresholdSeconds(prefs);
  if (threshold === undefined) return;

  const idleSeconds = getSystemIdleSeconds();
  if (idleSeconds < threshold) return;

  for (const timeout of timeouts) {
    if (state.activeBreak?.timeoutId === timeout.id) continue;
    if (idleSeconds >= timeout.breakSeconds) resetRuntime(state, timeout, now);
  }
}

/** The break screen opacity from the extension preferences, from 0 to 1. */
export function breakScreenOpacity(prefs: Preferences): number {
  return Number(prefs.overlayOpacity) || 0.92;
}

function startBreak(timeout: Timeout, state: RuntimeState, now: number, delayMs: number, prefs: Preferences) {
  const runtime = state.timeouts[timeout.id] ?? freshRuntime(timeout, now);
  state.timeouts[timeout.id] = runtime;

  const unlimited = timeout.maxSnoozes <= 0;
  const snoozesLeft = unlimited ? Infinity : timeout.maxSnoozes - runtime.snoozeCount;
  const canSnooze = timeout.allowSnooze && timeout.snoozeSeconds > 0 && snoozesLeft > 0;
  const snoozeLabel = canSnooze
    ? `Snooze ${formatDuration(timeout.snoozeSeconds)}${unlimited ? "" : ` (${snoozesLeft} left)`}`
    : null;

  const skipLabel = timeout.allowSkip ? "Skip Break" : null;

  const breakId = randomUUID();
  const startDelaySeconds = Math.max(0, Math.round(delayMs / 1000));
  const pid = launchOverlay({
    breakId,
    durationSeconds: timeout.breakSeconds,
    startDelaySeconds,
    resultPath: path.join(resultsDir(), `${breakId}.json`),
    snoozeLabel,
    skipLabel,
    playSound: prefs.playSound,
    screen: buildScreen(loadBreakScreenStyle(), {
      name: timeout.name,
      message: timeout.message,
      durationSeconds: timeout.breakSeconds,
      hasButtons: snoozeLabel !== null || skipLabel !== null,
      opacity: breakScreenOpacity(prefs),
    }),
  });

  const startsAt = now + startDelaySeconds * 1000;
  state.activeBreak = {
    id: breakId,
    timeoutId: timeout.id,
    pid,
    startsAt,
    endsAt: startsAt + timeout.breakSeconds * 1000,
  };
}

/**
 * Removes a queued or running break screen without counting it as a break, e.g. because its countdown restarts.
 * With `timeoutId`, only a break of that timeout is cancelled.
 */
function cancelBreak(state: RuntimeState, timeoutId?: string) {
  const active = state.activeBreak;
  if (!active || (timeoutId !== undefined && active.timeoutId !== timeoutId)) return;
  killProcessGroup(active.pid);
  state.activeBreak = undefined;
}

function stopBreak(timeouts: Timeout[], state: RuntimeState, now: number) {
  if (!state.activeBreak) return;
  killProcessGroup(state.activeBreak.pid);
  applyResult(timeouts, state, { breakId: state.activeBreak.id, action: "skipped", at: now });
}

// ---------------------------------------------------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------------------------------------------------

/** One run of the background scheduler: reconciles state and starts due breaks. */
export async function runSchedulerTick() {
  const prefs = getPreferenceValues<Preferences.Scheduler>();
  await withLock(() => {
    const now = Date.now();
    const timeouts = loadTimeouts();
    const state = loadState();

    reconcile(timeouts, state, now);
    if (!isPaused(state, now)) handleIdleTime(timeouts, state, now, prefs);
    state.lastTickAt = now;

    if (!isPaused(state, now)) {
      const eligible = timeouts.filter((t) => t.enabled && !state.timeouts[t.id].outsideSchedule);

      // Only breaks whose screen would appear inside the timeout's active days and hours.
      const startsInSchedule = (timeout: Timeout) =>
        isWithinSchedule(timeout, new Date(Math.max(now, state.timeouts[timeout.id].nextBreakAt)));

      for (const timeout of eligible) {
        const runtime = state.timeouts[timeout.id];
        const dueIn = runtime.nextBreakAt - now;
        if (
          timeout.notifyBefore &&
          startsInSchedule(timeout) &&
          dueIn > 0 &&
          dueIn <= LOOKAHEAD_MS + NOTIFY_AHEAD_MS &&
          runtime.notifiedFor !== runtime.nextBreakAt &&
          state.activeBreak?.timeoutId !== timeout.id
        ) {
          showNotification(
            timeout.name,
            `Break of ${formatDuration(timeout.breakSeconds)} starts in ${formatRemaining(dueIn / 1000)}`,
          );
          runtime.notifiedFor = runtime.nextBreakAt;
        }
      }

      if (!state.activeBreak) {
        const due = eligible
          .filter((t) => state.timeouts[t.id].nextBreakAt - now <= LOOKAHEAD_MS && startsInSchedule(t))
          // Prefer the longest break; it counts for the shorter ones too.
          .sort(
            (a, b) =>
              b.breakSeconds - a.breakSeconds || state.timeouts[a.id].nextBreakAt - state.timeouts[b.id].nextBreakAt,
          );
        if (due.length > 0) {
          const timeout = due[0];
          startBreak(timeout, state, now, state.timeouts[timeout.id].nextBreakAt - now, prefs);
        }
      }
    }

    saveState(state);
  });
}

/** Reconciles and returns the current timeouts and state, for displaying them. */
export async function getSnapshot(): Promise<Snapshot> {
  return withLock(() => {
    const now = Date.now();
    const timeouts = loadTimeouts();
    const state = loadState();
    reconcile(timeouts, state, now);
    saveState(state);
    return { timeouts, state };
  });
}

/** Runs a mutation of timeouts and state under the lock, after reconciling. */
async function mutate(
  fn: (timeouts: Timeout[], state: RuntimeState, now: number) => Timeout[] | void,
): Promise<Snapshot> {
  return withLock(() => {
    const now = Date.now();
    let timeouts = loadTimeouts();
    const state = loadState();
    reconcile(timeouts, state, now);
    const updated = fn(timeouts, state, now);
    if (updated) {
      timeouts = updated;
      saveTimeouts(timeouts);
      reconcile(timeouts, state, now);
    }
    saveState(state);
    return { timeouts, state };
  });
}

export function saveTimeout(timeout: Timeout) {
  return mutate((timeouts, state, now) => {
    const existing = timeouts.find((t) => t.id === timeout.id);
    const timingChanged =
      !existing || existing.intervalSeconds !== timeout.intervalSeconds || (!existing.enabled && timeout.enabled);
    const active = state.activeBreak?.timeoutId === timeout.id ? state.activeBreak : undefined;
    if (active && !timeout.enabled) {
      stopBreak(timeouts, state, now);
    } else if (active && (timingChanged || active.startsAt > now)) {
      // A queued screen still has the old settings; the scheduler queues it again with the new ones.
      cancelBreak(state, timeout.id);
    }
    if (timingChanged) resetRuntime(state, timeout, now);
    return existing ? timeouts.map((t) => (t.id === timeout.id ? timeout : t)) : [...timeouts, timeout];
  });
}

export function deleteTimeout(id: string) {
  return mutate((timeouts, state, now) => {
    if (state.activeBreak?.timeoutId === id) stopBreak(timeouts, state, now);
    return timeouts.filter((t) => t.id !== id);
  });
}

export function setTimeoutEnabled(id: string, enabled: boolean) {
  return mutate((timeouts, state, now) => {
    const timeout = timeouts.find((t) => t.id === id);
    if (!timeout) return;
    if (!enabled && state.activeBreak?.timeoutId === id) stopBreak(timeouts, state, now);
    if (enabled) resetRuntime(state, timeout, now);
    return timeouts.map((t) => (t.id === id ? { ...t, enabled } : t));
  });
}

export function resetTimeout(id: string) {
  return mutate((timeouts, state, now) => {
    const timeout = timeouts.find((t) => t.id === id);
    if (!timeout) return;
    cancelBreak(state, id);
    resetRuntime(state, timeout, now);
  });
}

export function resetAllTimeouts() {
  return mutate((timeouts, state, now) => {
    cancelBreak(state);
    for (const timeout of timeouts) resetRuntime(state, timeout, now);
  });
}

/** Shows the break screen for a timeout right away. */
export function startBreakNow(id: string) {
  const prefs = getPreferenceValues<Preferences>();
  return mutate((timeouts, state, now) => {
    const timeout = timeouts.find((t) => t.id === id);
    if (!timeout) throw new Error("Timeout not found");
    stopBreak(timeouts, state, now);
    startBreak(timeout, state, now, 0, prefs);
  });
}

/** Ends the break screen that is currently shown, counting it as skipped. */
export function stopActiveBreak() {
  return mutate((timeouts, state, now) => stopBreak(timeouts, state, now));
}

/** Pauses all timeouts for `minutes`, or indefinitely when `minutes` is undefined. */
export function pauseAll(minutes?: number) {
  return mutate((timeouts, state, now) => {
    stopBreak(timeouts, state, now);
    state.pausedUntil = minutes === undefined ? PAUSED_INDEFINITELY : now + minutes * 60_000;
  });
}

export function resumeAll() {
  return mutate((timeouts, state, now) => {
    state.pausedUntil = undefined;
    for (const timeout of timeouts) resetRuntime(state, timeout, now);
  });
}

/** Changes the look of the break screen and returns the new style. */
export async function updateBreakScreenStyle(changes: StyleChanges): Promise<BreakScreenStyle> {
  let style = loadBreakScreenStyle();
  await mutate((_, state, now) => {
    style = { ...loadBreakScreenStyle(), ...changes };
    saveBreakScreenStyle(style);
    // A queued screen still has the old look; the scheduler queues it again with the new one.
    if (state.activeBreak && state.activeBreak.startsAt > now) cancelBreak(state);
  });
  return style;
}
