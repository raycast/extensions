import { getPreferenceValues, launchCommand, LaunchType, LocalStorage, showHUD, showToast, Toast } from "@raycast/api";
import { Schedule } from "./interfaces";
import {
  windowsGetCaffeinationState,
  windowsStartCaffeinate,
  windowsStopCaffeinate,
  windowsStopCaffeinateIfMatches,
} from "./windowsApi";
import { parseCaffeinateTimeout } from "./duration";
import { getSleepOptions, SleepOptions } from "./sleepOptions";
import { getUserStopDecision } from "./userStopPolicy";
import { batteryRefusedMessage, batteryStoppedMessage, getBatteryBlock, recordPowerSource } from "./battery";
import {
  CaffeinationReason,
  CaffeinationState,
  calendarEnd,
  conditionalStopResult,
  ConditionalStopResult,
  getMacCaffeinationState,
  LegacySession,
  parsePrevention,
  parseReason,
  SessionPrevention,
  startMacCaffeinate,
  stateAfter,
  stopMacCaffeinate,
  stopMacCaffeinateIfMatches,
  stopMacCaffeinateSession,
  stopMacLegacyCaffeinate,
} from "./caffeination";

export type { Schedule, CaffeinationReason, CaffeinationState, LegacySession, SessionPrevention };

export type Updates = {
  menubar: boolean;
  status: boolean;
};

/** The durations the menu bar and the widget offer. */
export const DURATION_PRESETS: { label: string; seconds: number }[] = [
  { label: "10 Minutes", seconds: 10 * 60 },
  { label: "30 Minutes", seconds: 30 * 60 },
  { label: "1 Hour", seconds: 1 * 3600 },
  { label: "2 Hours", seconds: 2 * 3600 },
  { label: "4 Hours", seconds: 4 * 3600 },
  { label: "8 Hours", seconds: 8 * 3600 },
  { label: "12 Hours", seconds: 12 * 3600 },
];

/** What the menu bar and the widget build on before the first scan lands. */
export const EMPTY_STATE: CaffeinationState = {
  isRunning: false,
  isManaged: false,
  sessionId: null,
  externalCount: process.platform === "win32" ? null : 0,
  totalSeconds: null,
  startTime: null,
};

const CAFFEINATION_REASON_KEY = "caffeinationReason";

type WindowsSessionInfo = Pick<CaffeinationState, "reason" | "prevention">;

async function setWindowsSessionInfo(sessionId: string, info: WindowsSessionInfo) {
  await LocalStorage.setItem(CAFFEINATION_REASON_KEY, JSON.stringify({ sessionId, ...info }));
}

async function getWindowsSessionInfo(sessionId: string | null): Promise<WindowsSessionInfo> {
  const raw = await LocalStorage.getItem<string>(CAFFEINATION_REASON_KEY);
  if (!raw || !sessionId) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("sessionId" in value) || value.sessionId !== sessionId) return {};
    return {
      reason: "reason" in value ? parseReason(value.reason) : undefined,
      prevention: "prevention" in value ? parsePrevention(value.prevention) : undefined,
    };
  } catch {
    return {};
  }
}

export async function getCaffeinationState(): Promise<CaffeinationState> {
  if (process.platform !== "win32") return getMacCaffeinationState();
  const state = await windowsGetCaffeinationState();
  return { ...state, ...(state.isManaged ? await getWindowsSessionInfo(state.sessionId) : {}) };
}

/**
 * Show a failure toast, or a HUD when Raycast refuses toasts. The menu bar command is
 * often loaded in the background (its interval, or the relaunch after every start/stop),
 * and its item actions then run in that background launch, where showToast throws
 * "Toast API is not available when command is launched in background".
 * `hud` replaces the default "title: message" text when the toast's action would be lost.
 * Never throws: it runs last in catch blocks, where an escaping error breaks the menu.
 */
export async function showFailure(options: Toast.Options, hud?: string) {
  try {
    await showToast(options);
    return;
  } catch (error) {
    console.error(error);
  }
  try {
    await showHUD(hud ?? (options.message ? `${options.title}: ${options.message}` : options.title));
  } catch (error) {
    console.error(error);
  }
}

/** Apply the same schedule policy before any user-requested stop or optimistic update. */
export async function prepareUserStop() {
  const decision = getUserStopDecision(
    await getSchedule(),
    getPreferenceValues<Preferences>().decaffeinatePausesSchedules,
  );
  if (!decision.allowed) {
    await showFailure(
      {
        style: Toast.Style.Failure,
        title: "Caffeination schedule running",
        message: "Pause to decaffeinate",
        primaryAction: {
          title: "Open Schedules",
          onAction: () => launchCommand({ name: "addSchedule", type: LaunchType.UserInitiated }),
        },
      },
      "Caffeination schedule running: pause it in Schedule Caffeination to decaffeinate",
    );
  }
  return decision;
}

export function stoppedCaffeinationMessage(state: CaffeinationState, schedulePaused = false): string {
  const message = schedulePaused ? "Coffee caffeination stopped (schedule paused)" : "Coffee caffeination stopped";
  return state.externalCount ? `${message}; external caffeination remains active` : message;
}

export type StartResult = Pick<CaffeinationState, "sessionId" | "prevention"> & {
  /** The message for the user when the Battery Limit refused the start. */
  batteryRefusal?: string;
};

/**
 * Returns the new session ID and what it prevents, if the session is still running.
 *
 * Starts nothing while the Battery Limit applies. A start the user asked for then also ends the
 * session still running and says so; an automatic one changes nothing.
 *
 * `pauseRunningSchedule` pauses today's schedule only if it's running, since pausing one that hasn't started would
 * keep it off until the user resumes it. A start the Battery Limit refuses pauses nothing.
 * `onlyIfStopped` only applies on macOS.
 */
export async function startCaffeinate(
  updates: Updates,
  hudMessage?: string,
  additionalArgs?: string,
  reason?: CaffeinationReason,
  options?: { automatic?: boolean; onlyIfStopped?: boolean; pauseRunningSchedule?: boolean },
): Promise<StartResult> {
  const limit = await getBatteryBlock();
  if (limit !== undefined) {
    if (options?.automatic) return { sessionId: null, batteryRefusal: batteryRefusedMessage(limit) };
    // A session still running would end on the next check anyway.
    const stopped = await stopForBatteryLimit(await getCaffeinationState());
    const batteryRefusal = stopped ? batteryStoppedMessage(limit) : batteryRefusedMessage(limit);
    const refresh = update(updates);
    if (hudMessage) await showHUD(batteryRefusal);
    await refresh;
    return { sessionId: null, batteryRefusal };
  }
  if (options?.pauseRunningSchedule) await pauseRunningSchedule();
  const extraArgs = additionalArgs?.split(/\s+/).filter(Boolean) ?? [];
  const timeout = parseCaffeinateTimeout(extraArgs);
  let session: Pick<CaffeinationState, "sessionId" | "prevention">;
  if (process.platform === "win32") {
    const started = await windowsStartCaffeinate(additionalArgs, timeout === null ? undefined : calendarEnd(reason));
    await setWindowsSessionInfo(started.sessionId, { reason, prevention: started.prevention });
    session = started;
  } else {
    const sleepOptions = await getSleepOptions();
    const started = await startMacCaffeinate(generateArgs(sleepOptions, timeout !== null, extraArgs), reason, {
      allowScreenSaver: sleepOptions.preventDisplay && sleepOptions.allowScreenSaver,
      allowDisplaySleepWhenLocked: sleepOptions.preventDisplay && sleepOptions.allowDisplaySleepWhenLocked,
      onlyIfStopped: options?.onlyIfStopped,
    });
    if (!started) return { sessionId: null };
    session = { sessionId: started.sessionId, prevention: started.prevention };
  }

  // showHUD closes the window and Raycast 2 unloads view commands, so spawn
  // and persist must finish first. Don't await menu-bar/status refreshes
  // before the HUD — they run in their own processes once launchCommand is called.
  const refresh = update(updates);
  if (hudMessage) {
    await showHUD(hudMessage);
  }
  await refresh;
  return session;
}

export async function stopCaffeinate(
  updates: Updates,
  showFeedback = false,
  options?: { pauseRunningSchedule?: boolean },
) {
  const pausedSchedule = options?.pauseRunningSchedule ? await pauseRunningSchedule() : undefined;
  let state: CaffeinationState | undefined;
  try {
    if (process.platform === "win32") {
      await windowsStopCaffeinate();
    } else {
      state = await stopMacCaffeinate();
    }
  } catch (e) {
    if (pausedSchedule) await restorePausedSchedule(pausedSchedule);
    throw e;
  }
  state ??= await stateAfter(getCaffeinationState);
  await recordPowerSource();
  // Windows reasons are tied to worker identity. Leave them in place so a
  // concurrent replacement cannot lose its metadata during this stop's cleanup.
  if (process.platform !== "win32") await LocalStorage.removeItem(CAFFEINATION_REASON_KEY);

  const refresh = update(updates);
  if (showFeedback) {
    await showHUD(stoppedCaffeinationMessage(state, Boolean(pausedSchedule)));
  }
  await refresh;
  return state;
}

async function pauseRunningSchedule(): Promise<Schedule | undefined> {
  const schedule = await getSchedule();
  if (!schedule || !isTodaysSchedule(schedule) || !schedule.IsRunning) return undefined;
  await changeScheduleState("decaffeinate", schedule);
  return schedule;
}

async function restorePausedSchedule(schedule: Schedule) {
  schedule.IsManuallyDecafed = false;
  schedule.IsRunning = true;
  await LocalStorage.setItem(schedule.day, JSON.stringify(schedule));
}

/** Stop a session started by Coffee before this version tracked ownership (macOS only). */
export async function stopLegacyCaffeinate(
  updates: Updates,
  legacy: LegacySession,
  options?: { pauseRunningSchedule?: boolean },
) {
  const pausedSchedule = options?.pauseRunningSchedule ? await pauseRunningSchedule() : undefined;
  let state: CaffeinationState;
  try {
    state = await stopMacLegacyCaffeinate(legacy);
  } catch (e) {
    if (pausedSchedule) await restorePausedSchedule(pausedSchedule);
    throw e;
  }
  await update(updates);
  return state;
}

export async function stopCaffeinateForBatteryLimit(updates: Updates, state: CaffeinationState): Promise<boolean> {
  const stopped = await stopForBatteryLimit(state);
  if (stopped) await update(updates);
  return stopped;
}

/** Stops the session in `state` only if it is still the current one. macOS only, like the Battery Limit. */
async function stopForBatteryLimit(state: CaffeinationState): Promise<boolean> {
  if (!state.isManaged || !state.sessionId) return false;
  const { stopped } = await stopMacCaffeinateSession(state.sessionId);
  // Still marked as running, the schedule would block Decaffeinate or be paused by it. A session that replaced the
  // schedule's own leaves today's schedule marked as running too.
  if (stopped) {
    await markScheduleStopped(
      state.reason?.kind === "schedule" ? state.reason.day : numberToDayString(new Date().getDay()).toLowerCase(),
    );
  }
  return stopped;
}

async function markScheduleStopped(day: string) {
  const schedule = parseSchedule(await LocalStorage.getItem(day));
  if (!schedule?.IsRunning) return;
  schedule.IsRunning = false;
  await LocalStorage.setItem(day, JSON.stringify(schedule));
}

/** Schedule expiry must not stop a session that replaced the one it observed. */
export async function stopCaffeinateIfMatches(
  updates: Updates,
  expectedSessionId: string,
): Promise<ConditionalStopResult> {
  let result: ConditionalStopResult;
  if (process.platform === "win32") {
    const state = await getCaffeinationState();
    if (state.sessionId !== expectedSessionId || state.reason?.kind !== "schedule") return { stopped: false, state };
    const stopped = await windowsStopCaffeinateIfMatches(expectedSessionId);
    result = await conditionalStopResult(stopped, getCaffeinationState);
  } else {
    result = await stopMacCaffeinateIfMatches(expectedSessionId);
  }
  // The conditional path deliberately does not clear shared Windows reason
  // metadata: a replacement may already have saved its own bound reason.
  if (result.stopped) await update(updates);
  return result;
}

/** Refresh the menu bar and the status command after something changed what they show. */
export async function update(updates: Updates) {
  const tasks: Promise<void>[] = [];
  if (updates.menubar) {
    tasks.push(tryLaunchCommand("index", {}));
  }
  if (updates.status) {
    tasks.push(tryLaunchCommand("status", { skipScheduleMonitorHeartbeat: true }));
  }
  await Promise.all(tasks);
}

async function tryLaunchCommand(commandName: string, context: { skipScheduleMonitorHeartbeat?: boolean }) {
  try {
    await launchCommand({ name: commandName, type: LaunchType.Background, context });
  } catch {
    // Command might not be enabled
  }
}

function generateArgs(preferences: SleepOptions, timed: boolean, extraArgs: string[]) {
  const flags = [];

  if (preferences.preventDisplay) flags.push("d");
  if (preferences.preventDisk) flags.push("m");
  if (preferences.preventSystem) flags.push("i");
  if (preferences.preventSleepOnAC) flags.push("s");

  const args = [];
  // With -t, caffeinate holds -u for the whole session, and -u keeps the display awake.
  // Without -t, caffeinate drops -u after 5 s and -m with it, but given no flag at all it asserts -i.
  if (timed ? preferences.preventDisplay : flags.length === 0) args.push("-u");
  if (flags.length > 0) args.push(`-${flags.join("")}`);
  args.push(...extraArgs);

  return args;
}

export function deviceName(): "PC" | "Mac" {
  return process.platform === "win32" ? "PC" : "Mac";
}

/** Why Coffee's session isn't keeping the computer awake, or undefined if it is. */
export function sleepCaveat({ display, system, systemOnAC }: SessionPrevention): string | undefined {
  const bothOff = "because Prevent display sleep and Prevent system sleep are off for this session";
  if (process.platform === "win32") {
    if (system) return undefined;
    // Per Microsoft's System Sleep Criteria, Windows idle-sleeps unless ES_SYSTEM_REQUIRED is held.
    return `it isn't keeping your PC awake ${display ? "because Prevent system sleep is off for this session" : bothOff}`;
  }
  // While the display can't idle-sleep, neither can the Mac.
  if (display || system) return undefined;
  return systemOnAC
    ? `it keeps your Mac awake only on AC power ${bothOff}`
    : `it isn't keeping your Mac awake ${bothOff}`;
}

/** AI tool reply for a session that lasts `period`, such as "for 2h". */
export function caffeinationReply(period: string, prevention?: SessionPrevention): string {
  const caveat = prevention && sleepCaveat(prevention);
  if (caveat) return `Coffee is active ${period}, but ${caveat}`;
  return prevention ? `${deviceName()} will stay awake ${period}` : `Coffee is active ${period}`;
}

export async function isCoffeeRunning(): Promise<boolean> {
  return (await getCaffeinationState()).isManaged;
}

export function numberToDayString(dayIndex: number): string {
  const daysOfWeek = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return daysOfWeek[dayIndex];
}

export async function getSchedule(): Promise<Schedule | undefined> {
  const currentDate = new Date();
  const currentDayString = numberToDayString(currentDate.getDay()).toLowerCase();

  const stored = await LocalStorage.getItem(currentDayString);
  return parseSchedule(stored);
}

export function parseSchedule(value: unknown): Schedule | undefined {
  if (typeof value !== "string") return undefined;

  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const schedule = parsed as Record<string, unknown>;
    if (
      typeof schedule.day === "string" &&
      typeof schedule.from === "string" &&
      typeof schedule.to === "string" &&
      typeof schedule.IsManuallyDecafed === "boolean" &&
      typeof schedule.IsRunning === "boolean"
    ) {
      return {
        day: schedule.day,
        from: schedule.from,
        to: schedule.to,
        IsManuallyDecafed: schedule.IsManuallyDecafed,
        IsRunning: schedule.IsRunning,
      };
    }
  } catch {
    // Ignore unrelated local storage values.
  }

  return undefined;
}

export function schedulesEqual(a: Schedule | undefined, b: Schedule | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;

  return (
    a.day === b.day &&
    a.from === b.from &&
    a.to === b.to &&
    a.IsManuallyDecafed === b.IsManuallyDecafed &&
    a.IsRunning === b.IsRunning
  );
}

export async function changeScheduleState(operation: "caffeinate" | "decaffeinate", schedule: Schedule) {
  switch (operation) {
    case "caffeinate": {
      schedule.IsManuallyDecafed = false;
      schedule.IsRunning = false;
      await LocalStorage.setItem(schedule.day, JSON.stringify(schedule));
      break;
    }
    case "decaffeinate": {
      schedule.IsManuallyDecafed = true;
      schedule.IsRunning = false;
      await LocalStorage.setItem(schedule.day, JSON.stringify(schedule));
      break;
    }

    default:
      break;
  }
}

export function isTodaysSchedule(schedule: Schedule) {
  const currentDate = new Date();
  const currentDayString = numberToDayString(currentDate.getDay()).toLowerCase();

  if (schedule.day === currentDayString) return true;
  else return false;
}

export function isNotTodaysSchedule(schedule: Schedule) {
  const currentDate = new Date();
  const currentDayString = numberToDayString(currentDate.getDay()).toLowerCase();

  if (schedule.day === currentDayString) return false;
  else return true;
}

/*
Example usage:
console.log(formatDuration(1337000)); // Output: "15d 11h 23m 20s"
console.log(formatDuration(3600));    // Output: "1h"
console.log(formatDuration(65));      // Output: "1m 5s"
console.log(formatDuration(86400));   // Output: "1d"
*/
export function formatDuration(seconds: number): string {
  const units = [
    { label: "d", value: 86400 },
    { label: "h", value: 3600 },
    { label: "m", value: 60 },
    { label: "s", value: 1 },
  ];

  const result: string[] = [];

  for (const unit of units) {
    const amount = Math.floor(seconds / unit.value);
    seconds %= unit.value;
    if (amount > 0) {
      result.push(`${amount}${unit.label}`);
    }
  }

  return result.join(" ");
}
