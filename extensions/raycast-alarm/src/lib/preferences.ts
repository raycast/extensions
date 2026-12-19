import {
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
} from "@raycast/api";
import {
  DEFAULT_SETTINGS as defaults,
  SYSTEM_SOUNDS,
  type Alarm,
  type AlarmSettings,
} from "../core/types";
import { updateStore, writeSettings } from "../core/store";
import {
  ensureScheduleHealthy,
  stopRingingAlarms,
  syncSchedule,
} from "../backend/scheduler";

import { SOUNDS } from "../core/sounds";
import { recover } from "../backend/runner";
import { parseAlarmInput } from "../core/parser";
import { createAlarmFromParsed } from "../core/state-machine";
export function preferences(): AlarmSettings {
  const p = getPreferenceValues<Record<string, string | boolean>>();
  const number = (key: keyof AlarmSettings, values: number[]) =>
    values.includes(Number(p[key])) ? Number(p[key]) : Number(defaults[key]);
  const mode = p.menuBarDisplayMode;
  return {
    defaultSound: [...SOUNDS, ...SYSTEM_SOUNDS].includes(String(p.defaultSound))
      ? String(p.defaultSound)
      : defaults.defaultSound,
    soundVolume: number("soundVolume", [0.4, 0.6, 0.8, 1]),
    ringDurationSeconds: number("ringDurationSeconds", [30, 45, 60, 90]),
    autoSnoozeEnabled:
      typeof p.autoSnoozeEnabled === "boolean" ? p.autoSnoozeEnabled : true,
    autoSnoozeIntervalMinutes: number(
      "autoSnoozeIntervalMinutes",
      [1, 3, 5, 10, 15],
    ),
    autoSnoozeMaxCount:
      p.autoSnoozeMaxCount === "unlimited"
        ? "unlimited"
        : number("autoSnoozeMaxCount", [3, 5, 10]),
    defaultSnoozeMinutes: number("defaultSnoozeMinutes", [5, 10, 15]),
    menuBarDisplayMode:
      mode === "icon-only" || mode === "time" ? mode : "smart",
    hideMenuBarWhenEmpty: p.hideMenuBarWhenEmpty === true,
  };
}
export function initialize() {
  const settings = preferences();
  writeSettings(settings);
  return loadAlarms();
}
export const scheduleOptions = {
  caller: "raycast" as const,
  assetsPath: environment.assetsPath,
};
export function loadAlarms() {
  const rows = recover();
  ensureScheduleHealthy(scheduleOptions);
  return rows;
}
export async function mutate(change: (rows: Alarm[]) => Alarm[]) {
  const before: Alarm[] = [];
  recover();
  const data = updateStore((rows) => {
    before.push(...rows.filter((a) => a.status === "ringing"));
    return change(rows);
  });
  const stopped = before.filter(
    (a) =>
      !data.alarms.some(
        (x) => x.id === a.id && x.ringingSessionId === a.ringingSessionId,
      ),
  );
  const snoozed = stopped.filter((a) =>
    data.alarms.some((x) => x.id === a.id && x.status === "snoozed"),
  );
  if (stopped.length)
    stopRingingAlarms(
      stopped.filter((a) => !snoozed.includes(a)).map((a) => a.id),
      snoozed.map((a) => a.id),
    );
  try {
    syncSchedule(scheduleOptions);
  } catch (e) {
    throw Error(
      "Changes saved, scheduling failed. Use Repair Scheduler. " + String(e),
    );
  } finally {
    await launchCommand({
      name: "menu-bar-alarms",
      type: LaunchType.Background,
    }).catch(() => undefined);
  }
}
export function changeAlarm(a: Alarm, fn: (current: Alarm) => Alarm | null) {
  return mutate((rows) => {
    const current = rows.find((x) => x.id === a.id);
    if (
      !current ||
      current.triggerToken !== a.triggerToken ||
      current.status !== a.status ||
      current.updatedAt !== a.updatedAt
    )
      throw Error("Alarm changed. Reopen it to continue.");
    const replacement = fn(current);
    return rows.flatMap((x) =>
      x.id !== a.id ? [x] : replacement ? [replacement] : [],
    );
  });
}
export async function quickAdd(input: string) {
  const parsed = parseAlarmInput(input);
  if (!parsed.ok) throw Error(parsed.message);
  await mutate((rows) => [...rows, createAlarmFromParsed(parsed.value)]);
  return parsed.value;
}
export async function report(error: unknown) {
  await showToast({
    style: Toast.Style.Failure,
    title: error instanceof Error ? error.message : String(error),
  });
}
export function openManage(
  context: { edit?: string; newAlarm?: boolean; query?: string } = {},
) {
  return launchCommand({
    name: "manage-alarms",
    type: LaunchType.UserInitiated,
    context,
  });
}
