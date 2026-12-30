import { LocalStorage, environment } from "@raycast/api";
import { spawn } from "node:child_process";

import type { PomodoroSession } from "./pomodoro-machine";
import { getSessionSnapshot, nextSnoozeFireDate, shouldScheduleTimerElapsed } from "./pomodoro-machine";
import { getPomodoroConfig } from "./preferences";

const TIMER_SCHEDULER_KEY = "timer-scheduler-state";
const TIMER_ELAPSED_NOTIFIED_KEY = "timer-elapsed-notified-session-id";
const SNOOZE_NOTIFIED_KEY = "timer-snooze-notified";
const HARD_STOP_NOTIFIED_KEY = "timer-hard-stop-notified-session-id";
const TIMER_ELAPSED_COMMAND = "timer-elapsed";
/** Keep a due sleep only while its process is still alive and the deadline is recent. */
const BRIEF_PENDING_GRACE_MS = 5_000;
/** When hard-stop finish UI fails to open, wake timer-elapsed again after this delay. */
const HARD_STOP_RETRY_MS = 10_000;

type TimerSchedulerKind = "elapsed" | "snooze";

type TimerSchedulerState = {
  pid: number;
  sessionId: string;
  plannedEndAt: string;
  fireAt: string;
  kind: TimerSchedulerKind;
};

function escapeShellArgument(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** True when fireAt just crossed and the shell sleep is still running (ceil rounding). */
function isBrieflyPendingLive(current: TimerSchedulerState, now: number): boolean {
  const fireMs = new Date(current.fireAt).getTime();
  if (!Number.isFinite(fireMs)) {
    return false;
  }

  if (fireMs > now + 1_500) {
    return false;
  }

  if (fireMs <= now - BRIEF_PENDING_GRACE_MS) {
    return false;
  }

  return isPidAlive(current.pid);
}

export function buildCommandDeeplink(
  commandName: string,
  launchType: "background" | "userInitiated" = "background",
): string {
  return `raycast://extensions/${encodeURIComponent(
    environment.ownerOrAuthorName,
  )}/${encodeURIComponent(environment.extensionName)}/${encodeURIComponent(commandName)}?launchType=${launchType}`;
}

async function getTimerSchedulerState(): Promise<TimerSchedulerState | null> {
  const raw = await LocalStorage.getItem<string>(TIMER_SCHEDULER_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as TimerSchedulerState;
  } catch {
    await LocalStorage.removeItem(TIMER_SCHEDULER_KEY);
    return null;
  }
}

async function setTimerSchedulerState(state: TimerSchedulerState): Promise<void> {
  await LocalStorage.setItem(TIMER_SCHEDULER_KEY, JSON.stringify(state));
}

async function clearTimerSchedulerState(): Promise<void> {
  await LocalStorage.removeItem(TIMER_SCHEDULER_KEY);
}

export async function clearTimerElapsedNotification(): Promise<void> {
  await LocalStorage.removeItem(TIMER_ELAPSED_NOTIFIED_KEY);
  await LocalStorage.removeItem(SNOOZE_NOTIFIED_KEY);
  await LocalStorage.removeItem(HARD_STOP_NOTIFIED_KEY);
}

export async function hasTimerElapsedBeenNotified(sessionId: string): Promise<boolean> {
  const notifiedSessionId = await LocalStorage.getItem<string>(TIMER_ELAPSED_NOTIFIED_KEY);
  return notifiedSessionId === sessionId;
}

export async function markTimerElapsedNotified(sessionId: string): Promise<void> {
  await LocalStorage.setItem(TIMER_ELAPSED_NOTIFIED_KEY, sessionId);
}

export async function hasSnoozeIndexBeenNotified(sessionId: string, index: number): Promise<boolean> {
  const raw = await LocalStorage.getItem<string>(SNOOZE_NOTIFIED_KEY);
  if (!raw) {
    return false;
  }

  const separator = raw.lastIndexOf(":");
  if (separator <= 0) {
    return raw === `${sessionId}:${index}`;
  }

  const storedSessionId = raw.slice(0, separator);
  const storedIndex = Number.parseInt(raw.slice(separator + 1), 10);
  return storedSessionId === sessionId && Number.isFinite(storedIndex) && storedIndex >= index;
}

export async function markSnoozeIndexNotified(sessionId: string, index: number): Promise<void> {
  await LocalStorage.setItem(SNOOZE_NOTIFIED_KEY, `${sessionId}:${index}`);
}

export async function hasHardStopBeenNotified(sessionId: string): Promise<boolean> {
  const notifiedSessionId = await LocalStorage.getItem<string>(HARD_STOP_NOTIFIED_KEY);
  return notifiedSessionId === sessionId;
}

export async function markHardStopNotified(sessionId: string): Promise<void> {
  await LocalStorage.setItem(HARD_STOP_NOTIFIED_KEY, sessionId);
}

export async function clearHardStopNotified(): Promise<void> {
  await LocalStorage.removeItem(HARD_STOP_NOTIFIED_KEY);
}

/** Serialize claim + related LocalStorage reads within one Raycast process. */
let snoozeClaimChain: Promise<unknown> = Promise.resolve();

/** 同じスヌーズ回数を二重に鳴らさないための予約。成功した側だけ鳴らす。 */
export async function claimSnoozeIndex(sessionId: string, index: number): Promise<boolean> {
  const run = snoozeClaimChain.then(async () => {
    if (await hasSnoozeIndexBeenNotified(sessionId, index)) {
      return false;
    }

    await markSnoozeIndexNotified(sessionId, index);
    return true;
  });

  snoozeClaimChain = run.then(
    () => undefined,
    () => undefined,
  );

  return run;
}

export async function cancelTimerScheduler(): Promise<void> {
  const state = await getTimerSchedulerState();
  if (!state) {
    return;
  }

  try {
    process.kill(-state.pid, "SIGTERM");
  } catch {
    try {
      process.kill(state.pid, "SIGTERM");
    } catch {
      // stale pid を無視
    }
  }

  await clearTimerSchedulerState();
}

async function scheduleOpenAt(session: PomodoroSession, fireAtIso: string, kind: TimerSchedulerKind): Promise<void> {
  const delaySeconds = Math.max(0, Math.ceil((new Date(fireAtIso).getTime() - Date.now()) / 1000));
  const deeplink = buildCommandDeeplink(TIMER_ELAPSED_COMMAND, "background");
  const command =
    delaySeconds > 0
      ? `sleep ${delaySeconds}; open ${escapeShellArgument(deeplink)}`
      : `open ${escapeShellArgument(deeplink)}`;

  const child = spawn("/bin/sh", ["-c", command], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  if (!child.pid) {
    return;
  }

  await setTimerSchedulerState({
    pid: child.pid,
    sessionId: session.id,
    plannedEndAt: session.plannedEndAt,
    fireAt: fireAtIso,
    kind,
  });
}

export async function syncTimerScheduler(session: PomodoroSession | null): Promise<void> {
  if (!session) {
    await cancelTimerScheduler();
    await clearTimerElapsedNotification();
    return;
  }

  if (session.status === "paused") {
    await cancelTimerScheduler();
    return;
  }

  const now = Date.now();
  const config = getPomodoroConfig();

  if (shouldScheduleTimerElapsed(session, now)) {
    const fireAt = session.plannedEndAt;
    const current = await getTimerSchedulerState();
    if (current && current.sessionId === session.id && current.fireAt === fireAt) {
      return;
    }

    await cancelTimerScheduler();
    await scheduleOpenAt(session, fireAt, "elapsed");
    return;
  }

  const snapshot = getSessionSnapshot(session, now);
  if (snapshot.displayStatus === "awaiting_confirmation") {
    const current = await getTimerSchedulerState();
    // Keep a briefly-due live sleep so Status sync does not cancel it mid-fire.
    // After restart the pid is dead — replace that stale state instead of keeping it forever.
    if (current && current.sessionId === session.id && isBrieflyPendingLive(current, now)) {
      return;
    }

    const next = nextSnoozeFireDate(session, config, now);
    if (!next) {
      // Hard stop already reached: keep waking until finish UI opens successfully.
      if (await hasHardStopBeenNotified(session.id)) {
        await cancelTimerScheduler();
        return;
      }

      const retryAt = new Date(now + HARD_STOP_RETRY_MS).toISOString();
      if (current && current.sessionId === session.id && current.fireAt === retryAt && isPidAlive(current.pid)) {
        return;
      }

      if (current && current.sessionId === session.id) {
        const fireMs = new Date(current.fireAt).getTime();
        if (
          Number.isFinite(fireMs) &&
          fireMs > now &&
          fireMs <= now + HARD_STOP_RETRY_MS + 1_000 &&
          isPidAlive(current.pid)
        ) {
          return;
        }
      }

      await cancelTimerScheduler();
      await scheduleOpenAt(session, retryAt, "snooze");
      return;
    }

    const fireAt = next.toISOString();
    if (current && current.sessionId === session.id && current.fireAt === fireAt && isPidAlive(current.pid)) {
      return;
    }

    await cancelTimerScheduler();
    await scheduleOpenAt(session, fireAt, "snooze");
    return;
  }

  await cancelTimerScheduler();
}
