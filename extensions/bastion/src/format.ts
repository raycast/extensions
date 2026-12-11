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

export function sessionName(session: BastionSession): string {
  return session.presetName ?? (session.isLocked ? "Locked session" : "Focus session");
}

export function sessionKind(session: BastionSession): string {
  return session.isEndingEarly ? "Ending early" : session.isLocked ? "Locked" : "Normal";
}

/** `Until 3:40 PM`, in the system's 12- or 24-hour format. */
export function sessionEnd(session: BastionSession): string {
  const end = new Date(session.endTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `Until ${end}`;
}

export function limitText(limit: BastionLimit): string {
  if (limit.isUsedUp) {
    return "Blocked until tomorrow";
  }
  return limit.unit === "opens" ? `${limit.used} of ${limit.allowed} opens` : `${limit.used} of ${limit.allowed} min`;
}
