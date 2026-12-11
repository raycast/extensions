import { BastionLimit, BastionPreset, BastionSession } from "./status";

/**
 * `50 min`, `1 h 30`.
 * Must match DurationText.label in Packages/BastionCore/Sources/BastionWording/Common/DurationText.swift.
 */
export function lengthText(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const rest = minutes % 60;
  return rest === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${rest}`;
}

// Must match PresetText.detail in Packages/BastionCore/Sources/BastionWording/Presets/PresetText.swift.
export function presetDetail(preset: BastionPreset): string {
  return preset.isLocked ? `${lengthText(preset.minutes)} · Locked` : lengthText(preset.minutes);
}

/** Whole minutes left, rounded up, never below zero. */
export function minutesLeft(session: BastionSession, now: Date): number {
  return Math.max(0, Math.ceil((Date.parse(session.endTime) - now.getTime()) / 60_000));
}

export function sessionTitle(session: BastionSession, now: Date): string {
  const name = session.presetName ?? (session.isLocked ? "Locked session" : "Focus session");
  return `${name} · ${lengthText(minutesLeft(session, now))} left`;
}

export function sessionSubtitle(session: BastionSession): string {
  const end = new Date(session.endTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const kind = session.isEndingEarly ? "Ending early" : session.isLocked ? "Locked" : "Normal";
  return `Ends at ${end} · ${kind}`;
}

export function limitText(limit: BastionLimit): string {
  if (limit.isUsedUp) {
    return "Blocked until tomorrow";
  }
  return limit.unit === "opens" ? `${limit.used} of ${limit.allowed} opens` : `${limit.used} of ${limit.allowed} min`;
}
