import {
  Alert,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  LocalStorage,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { ExtensionPreferences } from "../api/client";
import { logTime } from "../api/time";
import { formatDateYMD, formatMinutes, formatTimeHM, truncate } from "./format";
import { tr } from "./i18n";
import { startTideFocus, stopTideFocus } from "./tide";

const TIMER_STORAGE_KEY = "fb_active_timer_v1";
const EIGHT_HOURS_MINUTES = 8 * 60;

export interface ActiveTimer {
  taskId: number;
  boardId: number;
  taskTitle: string;
  boardTitle?: string;
  startedAt: number; // epoch ms
}

export interface TimerTarget {
  taskId: number;
  boardId: number;
  taskTitle: string;
  boardTitle?: string;
}

export async function getActiveTimer(): Promise<ActiveTimer | null> {
  const raw = await LocalStorage.getItem<string>(TIMER_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ActiveTimer;
    if (
      typeof parsed?.taskId === "number" &&
      typeof parsed?.boardId === "number" &&
      typeof parsed?.startedAt === "number"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveActiveTimer(timer: ActiveTimer): Promise<void> {
  await LocalStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
}

export async function clearActiveTimer(): Promise<void> {
  await LocalStorage.removeItem(TIMER_STORAGE_KEY);
}

/** Round up to whole minutes, minimum 1 minute. */
export function calcElapsedMinutes(
  startedAt: number,
  endedAt = Date.now(),
): number {
  const elapsedMs = Math.max(0, endedAt - startedAt);
  return Math.max(1, Math.ceil(elapsedMs / 60000));
}

export async function refreshMenuBarTimer(): Promise<void> {
  try {
    await launchCommand({
      name: "timer-menubar",
      type: LaunchType.Background,
    });
  } catch {
    // Menu bar command may not be enabled yet; ignore safely.
  }
}

export async function startTaskTimer(
  target: TimerTarget,
  opts?: { triggerTide?: boolean; showFeedback?: boolean },
): Promise<ActiveTimer> {
  const timer: ActiveTimer = {
    taskId: target.taskId,
    boardId: target.boardId,
    taskTitle: target.taskTitle,
    boardTitle: target.boardTitle,
    startedAt: Date.now(),
  };
  await saveActiveTimer(timer);

  let tideWarning: string | undefined;
  let tideStarted = false;
  if (opts?.triggerTide !== false) {
    const tideRes = await startTideFocus();
    tideWarning = tideRes.warning;
    tideStarted = tideRes.method !== "skipped" && tideRes.ok;
  }

  await refreshMenuBarTimer();

  if (opts?.showFeedback !== false) {
    const prefs = getPreferenceValues<ExtensionPreferences>();
    const shortTitle = truncate(target.taskTitle, 30);
    if (tideWarning) {
      await showToast({
        style: Toast.Style.Success,
        title: tr(`Timer started: ${shortTitle}`, `开始计时：${shortTitle}`),
        message: tideWarning,
      });
    } else if (prefs.closeOnTimerToggle) {
      await showHUD(
        tr(`⏱ Timer started: ${shortTitle}`, `⏱ 开始计时：${shortTitle}`),
      );
      await closeMainWindow();
    } else {
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          `⏱ Timer started: ${shortTitle}`,
          `⏱ 开始计时：${shortTitle}`,
        ),
        message: tideStarted
          ? tr("Tide focus audio started", "已联动潮汐开始专注")
          : undefined,
      });
    }
  }

  return timer;
}

export interface StopTimerResult {
  stopped: boolean;
  discarded?: boolean;
  minutes?: number;
  timer?: ActiveTimer;
}

export async function stopActiveTimer(opts?: {
  quitTide?: boolean;
  customMessage?: string;
  showFeedback?: boolean;
}): Promise<StopTimerResult> {
  const timer = await getActiveTimer();
  if (!timer) {
    return { stopped: false };
  }

  const endedAt = Date.now();
  const minutes = calcElapsedMinutes(timer.startedAt, endedAt);

  // Guard against forgotten timers (> 8 hours)
  if (minutes > EIGHT_HOURS_MINUTES) {
    const formatted = formatMinutes(minutes);
    const confirmed = await confirmAlert({
      title: tr(
        `Timer has been running for ${formatted}`,
        `该任务已连续计时 ${formatted}`,
      ),
      message: tr(
        `Task "${timer.taskTitle}" exceeded 8 hours. Log all ${formatted} to FluentBoards? (Cancel to keep timing or discard via Action Panel.)`,
        `任务「${timer.taskTitle}」已超过 8 小时，确认要记录全部 ${formatted} 到工时中吗？（取消后可在操作菜单中选择“丢弃当前计时”或“手动记录工时”）`,
      ),
      primaryAction: {
        title: tr(`Log ${formatted}`, `记录 ${formatted}`),
      },
      dismissAction: {
        title: tr("Keep Running", "先不停止"),
      },
    });
    if (!confirmed) {
      return { stopped: false };
    }
  }

  const startDate = new Date(timer.startedAt);
  const endDate = new Date(endedAt);
  const message =
    opts?.customMessage ??
    tr(
      `Raycast Timer ${formatTimeHM(startDate)}–${formatTimeHM(endDate)}`,
      `计时 ${formatTimeHM(startDate)}–${formatTimeHM(endDate)}`,
    );

  const toast =
    opts?.showFeedback !== false
      ? await showToast({
          style: Toast.Style.Animated,
          title: tr("Logging work time…", "正在提交工时…"),
        })
      : null;

  try {
    await logTime(timer.boardId, timer.taskId, {
      billable_minutes: minutes,
      completed_at: formatDateYMD(endDate),
      message,
    });
  } catch (error) {
    // Keep local timer intact so user can retry
    const errMsg = error instanceof Error ? error.message : String(error);
    const failTitle = tr(
      "Failed to log time (local timer preserved)",
      "提交工时失败（已保留本地计时）",
    );
    if (toast) {
      toast.style = Toast.Style.Failure;
      toast.title = failTitle;
      toast.message = errMsg;
    } else {
      await showToast({
        style: Toast.Style.Failure,
        title: failTitle,
        message: errMsg,
      });
    }
    return { stopped: false };
  }

  await clearActiveTimer();

  let tideWarning: string | undefined;
  const prefs = getPreferenceValues<ExtensionPreferences>();
  if (opts?.quitTide !== false) {
    const tideRes = await stopTideFocus();
    tideWarning = tideRes.warning;
  }

  await refreshMenuBarTimer();

  if (opts?.showFeedback !== false) {
    const summary = tr(
      `Logged ${formatMinutes(minutes)} · ${truncate(timer.taskTitle, 28)}`,
      `已记录 ${formatMinutes(minutes)} · ${truncate(timer.taskTitle, 28)}`,
    );
    if (tideWarning && toast) {
      toast.style = Toast.Style.Success;
      toast.title = summary;
      toast.message = tideWarning;
    } else if (prefs.closeOnTimerToggle) {
      await showHUD(`✅ ${summary}`);
      await closeMainWindow();
    } else if (toast) {
      toast.style = Toast.Style.Success;
      toast.title = summary;
      toast.message =
        prefs.tideIntegration && prefs.quitTideOnStop !== false
          ? tr("Timer stopped and Tide closed", "已停止计时并退出潮汐")
          : tr("Timer stopped", "已停止计时");
    }
  }

  return { stopped: true, minutes, timer };
}

export async function discardActiveTimer(): Promise<boolean> {
  const timer = await getActiveTimer();
  if (!timer) return false;

  const confirmed = await confirmAlert({
    title: tr(
      `Discard timer for "${truncate(timer.taskTitle, 28)}"?`,
      `丢弃「${truncate(timer.taskTitle, 28)}」的当前计时？`,
    ),
    message: tr(
      `Elapsed ${formatMinutes(calcElapsedMinutes(timer.startedAt))}. No time entry will be submitted.`,
      `已计时 ${formatMinutes(calcElapsedMinutes(timer.startedAt))}，丢弃后不会提交到 FluentBoards。`,
    ),
    primaryAction: {
      title: tr("Discard Timer", "丢弃计时"),
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return false;

  await clearActiveTimer();
  await stopTideFocus();
  await refreshMenuBarTimer();
  await showToast({
    style: Toast.Style.Success,
    title: tr("Timer discarded", "已丢弃当前计时"),
  });
  return true;
}

export async function toggleTaskTimer(
  target: TimerTarget,
): Promise<ActiveTimer | null> {
  const current = await getActiveTimer();

  if (!current) {
    return startTaskTimer(target);
  }

  if (current.taskId === target.taskId) {
    const res = await stopActiveTimer();
    return res.stopped ? null : current;
  }

  const stopRes = await stopActiveTimer({
    quitTide: false,
    showFeedback: false,
  });
  if (!stopRes.stopped) {
    return current;
  }

  const next = await startTaskTimer(target, {
    triggerTide: true,
    showFeedback: false,
  });

  const loggedStr = formatMinutes(stopRes.minutes ?? 1);
  const prefs = getPreferenceValues<ExtensionPreferences>();
  if (prefs.closeOnTimerToggle) {
    await showHUD(
      tr(
        `⏱ Logged ${loggedStr} to "${truncate(current.taskTitle, 16)}", switched → "${truncate(target.taskTitle, 18)}"`,
        `⏱ 已记录 ${loggedStr} 到「${truncate(current.taskTitle, 16)}」，切换计时 →「${truncate(target.taskTitle, 18)}」`,
      ),
    );
    await closeMainWindow();
  } else {
    await showToast({
      style: Toast.Style.Success,
      title: tr(
        `Switched timer → ${truncate(target.taskTitle, 26)}`,
        `切换计时 → ${truncate(target.taskTitle, 26)}`,
      ),
      message: tr(
        `Logged ${loggedStr} to "${truncate(current.taskTitle, 20)}"`,
        `已保存 ${loggedStr} 到「${truncate(current.taskTitle, 20)}」`,
      ),
    });
  }
  return next;
}

export function useActiveTimer() {
  const [activeTimer, setActiveTimer] = useState<ActiveTimer | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  const reloadTimer = useCallback(async () => {
    const t = await getActiveTimer();
    setActiveTimer(t);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    reloadTimer();
  }, [reloadTimer]);

  useEffect(() => {
    if (!activeTimer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeTimer]);

  const handleToggleTimer = useCallback(async (target: TimerTarget) => {
    const next = await toggleTaskTimer(target);
    setActiveTimer(next);
    setNow(Date.now());
    return next;
  }, []);

  const handleStopTimer = useCallback(async () => {
    const res = await stopActiveTimer();
    if (res.stopped) {
      setActiveTimer(null);
    }
    setNow(Date.now());
    return res;
  }, []);

  const handleDiscardTimer = useCallback(async () => {
    const discarded = await discardActiveTimer();
    if (discarded) {
      setActiveTimer(null);
    }
    setNow(Date.now());
    return discarded;
  }, []);

  const elapsedMs = activeTimer ? Math.max(0, now - activeTimer.startedAt) : 0;

  return {
    activeTimer,
    elapsedMs,
    reloadTimer,
    handleToggleTimer,
    handleStopTimer,
    handleDiscardTimer,
  };
}
