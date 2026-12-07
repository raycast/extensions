import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { playAlarmForSession, stopLoopingAudio } from "./lib/audio";
import { getSessionSnapshot, isSnoozeHardStopReached, loadSession, snoozeRepeatIndex } from "./lib/pomodoro-state";
import { getPomodoroConfig } from "./lib/preferences";
import {
  cancelTimerScheduler,
  claimSnoozeIndex,
  clearHardStopNotified,
  hasHardStopBeenNotified,
  hasTimerElapsedBeenNotified,
  markHardStopNotified,
  markTimerElapsedNotified,
  syncTimerScheduler,
} from "./lib/timer-scheduler";

const POMODORO_STATUS_COMMAND = "pomodoro-status";
const FINISH_CURRENT_SESSION_COMMAND = "finish-current-session";

async function openPomodoroStatus(): Promise<void> {
  try {
    await launchCommand({
      name: POMODORO_STATUS_COMMAND,
      type: LaunchType.UserInitiated,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Pomodoro Status" });
  }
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

    await stopLoopingAudio();
    await playAlarmForSession(loaded.id, config, { force: true });

    try {
      await launchCommand({
        name: FINISH_CURRENT_SESSION_COMMAND,
        type: LaunchType.UserInitiated,
      });
      await markHardStopNotified(loaded.id);
      await cancelTimerScheduler();
    } catch (error) {
      await showFailureToast(error, { title: "Could not open Finish Current Session" });
      await clearHardStopNotified();
      // Reschedule a hard-stop retry wake (sync schedules even when next snooze is null).
      await syncTimerScheduler(loaded);
    }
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
