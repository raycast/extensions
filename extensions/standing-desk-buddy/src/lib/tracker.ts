import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { execFileSync } from "node:child_process";

export type Posture = "sitting" | "standing" | "away";

export type State = {
  posture: Posture;
  /** Epoch ms when the current posture started. */
  since: number;
  /** Local date (YYYY-MM-DD) the totals belong to. */
  day: string;
  /** Finished standing / sitting time today, excluding the current stretch. */
  standingMs: number;
  sittingMs: number;
  /** Last check-in by the widget or the reminder; a big gap means the Mac slept. */
  lastSeen: number;
  /** Cosmetic: this standing stretch began by escaping an overdue sit. */
  escaped?: boolean;
};

export const STORAGE_KEY = "state";
export const MINUTE = 60_000;
/** Idle below this means you're back at the keyboard. */
export const ACTIVE_MS = MINUTE;
/** A gap between check-ins longer than this counts as away (sleep, lid closed). */
export const SLEEP_GAP_MS = 10 * MINUTE;

export const dayKey = (t: number) => new Date(t).toLocaleDateString("sv-SE"); // YYYY-MM-DD
export const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);

export function toMinutes(value: string | undefined, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function formatMinutes(ms: number) {
  const m = Math.floor(ms / MINUTE);
  if (m < 60) return `${m}m`;
  const rest = m % 60;
  return rest ? `${Math.floor(m / 60)}h ${rest}m` : `${m / 60}h`;
}

/** Milliseconds since the last keyboard or mouse input, from macOS. 0 if it can't be read. */
export function idleMs() {
  try {
    const out = execFileSync("/usr/sbin/ioreg", ["-c", "IOHIDSystem", "-d", "4"], { encoding: "utf8" });
    const ns = out.match(/"HIDIdleTime" = (\d+)/)?.[1];
    return ns ? Number(ns) / 1e6 : 0;
  } catch {
    return 0;
  }
}

/** Books the current stretch (up to `t`) into today's totals and switches posture at `t`. */
export function switchTo(s: State, posture: Posture, t: number): State {
  const elapsed = Math.max(0, t - s.since);
  return {
    ...s,
    posture,
    since: t,
    standingMs: s.standingMs + (s.posture === "standing" ? elapsed : 0),
    sittingMs: s.sittingMs + (s.posture === "sitting" ? elapsed : 0),
  };
}

/** Fresh totals on a new day; a stretch running across midnight counts from midnight. */
export function rollOver(s: State, now: number): State {
  if (s.day === dayKey(now)) return s;
  return { ...s, day: dayKey(now), standingMs: 0, sittingMs: 0, since: Math.max(s.since, startOfDay(now)) };
}

/** Applies day rollover and AFK detection, then marks this check-in. */
export function update(prev: State, now: number, idle: number, afkAfterMs: number): State {
  let s = rollOver(prev, now);

  if (s.posture !== "away") {
    if (now - s.lastSeen > SLEEP_GAP_MS) {
      // The Mac slept: away from the last check-in, and back now if there's input.
      s = switchTo(s, "away", Math.max(s.since, s.lastSeen));
    } else if (idle >= afkAfterMs) {
      // No input for a while: away since the last input.
      s = switchTo(s, "away", Math.max(s.since, now - idle));
    }
  }

  // Back at the keyboard after a real break: resume sitting. A sleep gap already proves
  // you were away, so it only has to outlast the sleep threshold, not the idle setting.
  if (s.posture === "away" && idle < ACTIVE_MS && now - s.since >= Math.min(afkAfterMs, SLEEP_GAP_MS)) {
    s = switchTo(s, "sitting", now);
  }

  return { ...s, lastSeen: now };
}

export async function loadState(now: number): Promise<State> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  const fresh: State = { posture: "sitting", since: now, day: dayKey(now), standingMs: 0, sittingMs: 0, lastSeen: now };
  return raw ? { ...fresh, ...JSON.parse(raw) } : fresh;
}

export const saveState = (s: State) => LocalStorage.setItem(STORAGE_KEY, JSON.stringify(s));

/**
 * The one way to change the saved state: reads the latest copy from storage, applies
 * `change`, and saves the result. The widget and the background reminder both write, so
 * neither may save a copy it read earlier, or it would erase the other's change.
 */
export async function mutate(change: (s: State, now: number) => State): Promise<State> {
  const now = Date.now();
  const next = change(await loadState(now), now);
  await saveState(next);
  return next;
}

/** The user's preferences as milliseconds, with defaults for empty or invalid values. */
export function readSettings() {
  const prefs = getPreferenceValues<Preferences>();
  return {
    goalMs: toMinutes(prefs.goalMinutes, 120) * MINUTE,
    remindMs: toMinutes(prefs.remindAfterMinutes, 30) * MINUTE,
    afkMs: toMinutes(prefs.afkAfterMinutes, 5) * MINUTE,
  };
}

/** How overdue a sit is: 0-5, 5-15, 15-30 and 30+ minutes past the reminder. */
export function hotTier(overMs: number): 0 | 1 | 2 | 3 {
  const m = overMs / MINUTE;
  return m < 5 ? 0 : m < 15 ? 1 : m < 30 ? 2 : 3;
}
