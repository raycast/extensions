import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { lock } from "proper-lockfile";
import { environment, LocalStorage, getPreferenceValues } from "@raycast/api";
import { WorkPlan } from "./calendar";
import {
  DayType,
  OvertimeAccount,
  Schedule,
  Session,
  ReminderState,
  TrackingState,
  TrackingSettings,
  WorkCalendar,
} from "./types";
import { ScheduleHistory, updateSchedule } from "./balance";
import { dayKey, getActiveSession, normalizeWorkDays } from "./utils";

const SESSIONS_KEY = "clocky.sessions";
const VACATION_KEY = "clocky.vacationDays";
const TRACKING_KEY = "clocky.tracking";
const TRACKING_STATE_KEY = "clocky.status.state";
const REMINDER_KEY = "clocky.reminders";

const LEAVE_KEY = "clocky.leave";
const PLANS_KEY = "clocky.plans";
const SCHEDULE_KEY = "clocky.scheduleHistory";
const OVERTIME_KEY = "clocky.overtime";

type ForgotThresholds = {
  forgotClockOutMs: number;
  forgotClockInMs: number;
};

function toNumber(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

const ACTIVE_SLOT = "clocky.activeSlot";

async function activePrefix() {
  return (await LocalStorage.getItem<string>(ACTIVE_SLOT)) === "alternate" ? "alternate." : "";
}

async function readData(key: string) {
  return LocalStorage.getItem<string>((await activePrefix()) + key);
}

async function writeData(key: string, value: string) {
  await LocalStorage.setItem((await activePrefix()) + key, value);
}

export async function getSessions(): Promise<Session[]> {
  const raw = await readData(SESSIONS_KEY);
  if (!raw) return [];
  // An unreadable history must not be counted as missed days or overwritten on clock-in.
  const sessions = JSON.parse(raw);
  if (!Array.isArray(sessions)) throw new Error("Invalid Clocky session data");
  // Keep the minute-by-minute activity checkpoint separate from the full session history.
  const active = getActiveSession(sessions);
  if (active?.automatic && active.lastActivity) {
    const state = await getTrackingState();
    if (
      state.activeId === active.id &&
      state.lastActivity &&
      Date.parse(state.lastActivity) > Date.parse(active.lastActivity)
    ) {
      active.lastActivity = state.lastActivity;
    }
  }
  return sessions;
}

async function saveSessions(sessions: Session[]) {
  await writeData(SESSIONS_KEY, JSON.stringify(sessions));
}

function getTargetConfig(): Schedule {
  const prefs = getPreferenceValues<Preferences>();
  const prefDays = toNumber(prefs.workDaysPerWeek);
  const workDaysPerWeek = normalizeWorkDays(prefDays && prefDays > 0 ? prefDays : 5);
  const weeklyHours = toNumber(prefs.targetWeeklyHours);
  return { targetHours: (weeklyHours && weeklyHours > 0 ? weeklyHours : 40) / workDaysPerWeek, workDaysPerWeek };
}

export async function getLeave(): Promise<WorkCalendar["leave"]> {
  const raw = await readData(LEAVE_KEY);
  if (raw) return JSON.parse(raw);
  // Import legacy vacation markers without changing their original storage.
  const legacy = await LocalStorage.getItem<string>(VACATION_KEY);
  const days: string[] = legacy ? JSON.parse(legacy) : [];
  return Object.fromEntries(days.map((day) => [day, "Vacation"]));
}

export function setLeave(key: string, value?: DayType) {
  return withDataLock(async () => {
    const leave = await getLeave();
    if (value) leave[key] = value;
    else delete leave[key];
    await writeData(LEAVE_KEY, JSON.stringify(leave));
    return leave;
  });
}

export async function getPlans(): Promise<WorkPlan[]> {
  const raw = await readData(PLANS_KEY);
  return raw ? JSON.parse(raw) : [];
}

async function savePlans(plans: WorkPlan[]) {
  const sorted = plans.toSorted((a, b) => a.from.localeCompare(b.from));
  await writeData(PLANS_KEY, JSON.stringify(sorted));
}

export function getWorkCalendar() {
  // Loading preferences can persist a change to the schedule history.
  return withDataLock(loadCalendar);
}

async function loadCalendar(): Promise<WorkCalendar> {
  const [raw, leave, plans] = await Promise.all([readData(SCHEDULE_KEY), getLeave(), getPlans()]);
  const history: (ScheduleHistory & { restoredPreferences?: Schedule }) | undefined = raw ? JSON.parse(raw) : undefined;
  const prefs = getTargetConfig();
  const original = history?.restoredPreferences;
  // A restore on a different Mac keeps its schedule until the user edits the local preferences.
  const keepRestored =
    original && original.targetHours === prefs.targetHours && original.workDaysPerWeek === prefs.workDaysPerWeek;
  const baseline = history && original ? { schedule: history.schedule, previous: history.previous } : history;
  const updated = keepRestored ? history : updateSchedule(baseline, prefs, dayKey());
  if (updated !== history) await writeData(SCHEDULE_KEY, JSON.stringify(updated));
  return { schedule: updated.schedule, previous: updated.previous, leave, plans };
}

export async function getAccount(): Promise<OvertimeAccount | undefined> {
  const raw = await readData(OVERTIME_KEY);
  return raw ? (JSON.parse(raw) ?? undefined) : undefined;
}

async function saveAccount(account: OvertimeAccount) {
  await writeData(OVERTIME_KEY, JSON.stringify(account));
}

// Retain the original bytes for manual recovery when normal parsing fails.
export async function readRawRecords() {
  const prefix = await activePrefix();
  const keys = [SESSIONS_KEY, SCHEDULE_KEY, LEAVE_KEY, PLANS_KEY, OVERTIME_KEY];
  const records = await Promise.all(keys.map(async (key) => [key, await LocalStorage.getItem<string>(prefix + key)]));
  return { ...Object.fromEntries(records), [VACATION_KEY]: await LocalStorage.getItem<string>(VACATION_KEY) };
}

// Stage a complete replacement in the inactive slot. A failed write leaves every live key intact.
async function replaceData(data: { sessions: Session[]; calendar: WorkCalendar; account: OvertimeAccount | null }) {
  const prefix = (await activePrefix()) ? "" : "alternate.";
  const { schedule, previous, leave, plans } = data.calendar;
  const history = { schedule, previous, restoredPreferences: getTargetConfig() };
  const values = {
    [SESSIONS_KEY]: data.sessions,
    [SCHEDULE_KEY]: history,
    [LEAVE_KEY]: leave,
    [PLANS_KEY]: plans ?? [],
    [OVERTIME_KEY]: data.account,
  };
  for (const [key, value] of Object.entries(values)) {
    await LocalStorage.setItem(prefix + key, JSON.stringify(value));
  }
  await saveTrackingState({});
  await saveReminders({});
  await LocalStorage.setItem(ACTIVE_SLOT, prefix ? "alternate" : "default");
}

const DEFAULT_FORGOT_CLOCK_OUT_MINUTES = 15;
const DEFAULT_FORGOT_CLOCK_IN_MINUTES = 30;

function minutesToMs(value: unknown, defaultMinutes: number): number {
  const minutes = toNumber(value);
  return (minutes && minutes > 0 ? minutes : defaultMinutes) * 60 * 1000;
}

export async function getForgotThresholds(): Promise<ForgotThresholds> {
  try {
    const prefs = getPreferenceValues<Preferences>();
    return {
      forgotClockOutMs: minutesToMs(prefs?.forgotClockOutThresholdMinutes, DEFAULT_FORGOT_CLOCK_OUT_MINUTES),
      forgotClockInMs: minutesToMs(prefs?.forgotClockInThresholdMinutes, DEFAULT_FORGOT_CLOCK_IN_MINUTES),
    };
  } catch {
    return {
      forgotClockOutMs: DEFAULT_FORGOT_CLOCK_OUT_MINUTES * 60 * 1000,
      forgotClockInMs: DEFAULT_FORGOT_CLOCK_IN_MINUTES * 60 * 1000,
    };
  }
}

export async function getTrackingState(): Promise<TrackingState> {
  const raw = await LocalStorage.getItem<string>(TRACKING_STATE_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as TrackingState;
  } catch {
    return {};
  }
}

export async function saveTrackingState(state: TrackingState) {
  await LocalStorage.setItem(TRACKING_STATE_KEY, JSON.stringify(state));
}

export async function getReminders(): Promise<ReminderState> {
  const raw = await LocalStorage.getItem<string>(REMINDER_KEY);
  return raw ? JSON.parse(raw) : {};
}

export async function saveReminders(state: ReminderState) {
  await LocalStorage.setItem(REMINDER_KEY, JSON.stringify(state));
}

export async function getTrackingSettings(): Promise<TrackingSettings> {
  const raw = await LocalStorage.getItem<string>(TRACKING_KEY);
  return raw ? JSON.parse(raw) : { enabled: false };
}

export async function saveTrackingSettings(settings: TrackingSettings) {
  await LocalStorage.setItem(TRACKING_KEY, JSON.stringify(settings));
}

export async function stopTrackingToday(now = new Date()) {
  const settings = await getTrackingSettings();
  if (settings.enabled) await saveTrackingSettings({ enabled: true, stoppedOn: dayKey(now) });
}

// Raycast runs commands in independent runtimes. Lock before reading, and hold through
// all writes, including checkpoints and switching the active slot during a restore.
// Callers inside the lock use loadCalendar to avoid acquiring the same lock twice.
const lockedData = { saveSessions, saveAccount, savePlans, loadCalendar, replaceData, loadClocky };

async function loadClocky() {
  const calendar = await loadCalendar();
  const [sessions, account, settings, tracking] = await Promise.all([
    getSessions(),
    getAccount(),
    getTrackingSettings(),
    getTrackingState(),
  ]);
  return { sessions, calendar, account, settings, tracking, now: new Date() };
}

export async function withDataLock<T>(operation: (data: typeof lockedData) => Promise<T>): Promise<T> {
  await mkdir(environment.supportPath, { recursive: true });
  const release = await lock(join(environment.supportPath, "clocky-data"), {
    realpath: false,
    retries: { retries: 40, minTimeout: 25, maxTimeout: 150 },
  });
  try {
    return await operation(lockedData);
  } finally {
    await release();
  }
}
