import type { BusyApi } from "../api/busy-api";
import { BusyError } from "../api/errors";
import type { BusyProfile, ProfileSlot, TimerSnapshot } from "../types/schemas";

const MINUTE = 60_000;
const MAX_MINUTES = 24 * 60;

type Snapshot = TimerSnapshot["snapshot"];

export function parseMinutes(input: string): number {
  const text = input.trim();
  const minutes = Number(text);
  if (!/^\d{1,4}$/.test(text) || minutes < 1 || minutes > MAX_MINUTES) {
    throw new BusyError("invalid-input", `Enter a whole number of minutes from 1 to ${MAX_MINUTES}.`);
  }
  return minutes;
}

/** Builds the first snapshot of a session from a profile that is saved on the device. */
export function snapshotFromProfile(profile: BusyProfile): Snapshot {
  const base = { card_id: profile.id, is_paused: false, busy_bar_settings: profile.busy_bar_settings };
  const timer = profile.timer_settings;
  switch (timer.type) {
    case "INFINITE":
      return { type: "INFINITE", ...base };
    case "SIMPLE":
      return { type: "SIMPLE", time_left_ms: timer.total_time_ms, ...base };
    case "INTERVAL":
      return {
        type: "INTERVAL",
        current_interval: 0,
        current_interval_time_total_ms: timer.interval_work_ms,
        current_interval_time_left_ms: timer.interval_work_ms,
        interval_settings: timer,
        ...base,
      };
  }
}

export async function startProfile(api: BusyApi, slot: ProfileSlot): Promise<void> {
  await apply(api, snapshotFromProfile(await api.profile(slot)));
}

/** Starts a session with the look of the BUSY profile. Without minutes it runs until it is stopped. */
export async function startSession(api: BusyApi, minutes?: number): Promise<void> {
  const profile = await api.profile("busy");
  const timer = minutes
    ? ({ type: "SIMPLE", total_time_ms: minutes * MINUTE } as const)
    : ({ type: "INFINITE" } as const);
  await apply(api, snapshotFromProfile({ ...profile, timer_settings: timer }));
}

export async function setPaused(api: BusyApi, isPaused: boolean): Promise<void> {
  const current = await api.snapshot();
  const { active, left } = timerState(current);
  if (!active) throw new BusyError("invalid-input", "No timer is active.");
  const snapshot = { ...current.snapshot, is_paused: isPaused };
  if (snapshot.type === "SIMPLE" && left !== null) snapshot.time_left_ms = left;
  if (snapshot.type === "INTERVAL" && left !== null) snapshot.current_interval_time_left_ms = left;
  await apply(api, snapshot);
}

export async function stopTimer(api: BusyApi): Promise<void> {
  const { snapshot } = await api.snapshot();
  await apply(api, { type: "NOT_STARTED", busy_bar_settings: snapshot.busy_bar_settings });
}

/** Milliseconds that remain in the current phase, or null for a timer without an end. */
export function getTimeLeft({ snapshot, snapshot_timestamp_ms }: TimerSnapshot, now = Date.now()): number | null {
  if (snapshot.type === "NOT_STARTED" || snapshot.type === "INFINITE") return null;
  const left = snapshot.type === "SIMPLE" ? snapshot.time_left_ms : snapshot.current_interval_time_left_ms;
  const elapsed = snapshot.is_paused ? 0 : Math.max(0, now - snapshot_timestamp_ms);
  return Math.max(0, left - elapsed);
}

export function timerState(timer: TimerSnapshot, now = Date.now()) {
  const { snapshot } = timer;
  const left = getTimeLeft(timer, now);
  if (snapshot.type === "NOT_STARTED" || (snapshot.type === "SIMPLE" && left === 0)) {
    return { active: false, paused: false, ticking: false, left, label: "Not Running" };
  }
  const time = left === null ? "Until Stopped" : `${formatDuration(left)} Left`;
  return {
    active: true,
    left,
    paused: snapshot.is_paused,
    ticking: !snapshot.is_paused && left !== null && left > 0,
    label: snapshot.is_paused ? `Paused, ${time}` : time,
  };
}

function formatDuration(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

async function apply(api: BusyApi, snapshot: Snapshot): Promise<void> {
  await api.setSnapshot({ snapshot, snapshot_timestamp_ms: Date.now() });
  const { snapshot: actual } = await api.snapshot();
  const paused = (value: Snapshot) => value.type !== "NOT_STARTED" && value.is_paused;
  if (actual.type !== snapshot.type || paused(actual) !== paused(snapshot)) {
    throw new BusyError("http", "The device did not apply the timer change.");
  }
}
