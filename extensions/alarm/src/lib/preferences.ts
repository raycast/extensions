import {
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import {
  DEFAULT_SETTINGS as defaults,
  SYSTEM_SOUNDS,
  type Alarm,
  type AlarmSettings,
} from "../core/types";
import { setDataDir, updateStore } from "../core/store";
import { showFailureToast } from "@raycast/utils";
import { SOUNDS } from "../core/sounds";

import { parseAlarmInput } from "../core/parser";
import { createAlarmFromParsed } from "../core/state-machine";
setDataDir(environment.supportPath);

export function preferences(): AlarmSettings {
  const p = getPreferenceValues<Preferences>();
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
export async function mutate(change: (rows: Alarm[]) => Alarm[]) {
  let ringing = false;
  updateStore((rows) => {
    ringing = rows.some((a) => a.status === "ringing");
    return change(rows);
  });
  // A running HUD observes the store directly. Relaunching its command could interrupt it.
  const backgroundMonitor =
    process.platform === "win32" ? "check-alarms" : "menu-bar-alarms";
  if (environment.entryPointName !== backgroundMonitor && !ringing) {
    // The background monitor or menu bar may be disabled. The alarm is already safely stored.
    await launchCommand({
      name: backgroundMonitor,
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
export async function report(
  error: unknown,
  title = "Could Not Update Alarms",
) {
  await showFailureToast(error, { title });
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
