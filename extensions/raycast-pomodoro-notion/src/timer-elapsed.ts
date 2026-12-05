import { LaunchType, launchCommand } from "@raycast/api";

import { playAlarmForSession, stopLoopingAudio } from "./lib/audio";
import {
  getSessionSnapshot,
  isSnoozeHardStopReached,
  loadSession,
  snoozeRepeatIndex,
} from "./lib/pomodoro-state";
import { getPomodoroConfig } from "./lib/preferences";
import {
  cancelTimerScheduler,
  claimSnoozeIndex,
  hasHardStopBeenNotified,
  hasTimerElapsedBeenNotified,
  markHardStopNotified,
  markTimerElapsedNotified,
  syncTimerScheduler,
} from "./lib/timer-scheduler";

const POMODORO_STATUS_COMMAND = "pomodoro-status";
const FINISH_CURRENT_SESSION_COMMAND = "finish-current-session";

async function openPomodoroStatus(): Promise<void> {
  await launchCommand({
    name: POMODORO_STATUS_COMMAND,
    type: LaunchType.UserInitiated,
  });
}

async function openFinishCurrentSession(): Promise<void> {
  await launchCommand({
    name: FINISH_CURRENT_SESSION_COMMAND,
    type: LaunchType.UserInitiated,
  });
}

export default async function Command() {
  const config = getPomodoroConfig();
  const loaded = await loadSession();

  if (!loaded) {
    await cancelTimerScheduler();
    return;
  }

  if (loaded.status === "paused") {
    await cancelTimerScheduler();
    return;
  }

  const now = Date.now();
  const snapshot = getSessionSnapshot(loaded, now);

  if (snapshot.displayStatus !== "awaiting_confirmation") {
    await syncTimerScheduler(loaded);
    return;
  }

  if (isSnoozeHardStopReached(loaded, now)) {
    if (await hasHardStopBeenNotified(loaded.id)) {
      await cancelTimerScheduler();
      return;
    }

    await markHardStopNotified(loaded.id);
    await stopLoopingAudio();
    await cancelTimerScheduler();
    await playAlarmForSession(loaded.id, config, { force: true });
    await openFinishCurrentSession();
    return;
  }

  if (!(await hasTimerElapsedBeenNotified(loaded.id))) {
    await markTimerElapsedNotified(loaded.id);
    await stopLoopingAudio();
    await cancelTimerScheduler();
    await playAlarmForSession(loaded.id, config);
    await openPomodoroStatus();
    await syncTimerScheduler(loaded);
    return;
  }

  const index = snoozeRepeatIndex(snapshot.overtimeMs, config);
  if (index <= 0) {
    await syncTimerScheduler(loaded);
    return;
  }

  if (!(await claimSnoozeIndex(loaded.id, index))) {
    await syncTimerScheduler(loaded);
    return;
  }

  await stopLoopingAudio();
  await cancelTimerScheduler();
  await playAlarmForSession(loaded.id, config, { force: true });
  // スヌーズは鐘だけで足りる。Status を開き直すと remount で再発火しやすいので開かない。
  await syncTimerScheduler(loaded);
}
