import { COCOA_EPOCH_OFFSET_SECONDS } from "./constants";
import { VorssaintDefaults } from "./defaults";

export const KEEP_AWAKE_SESSION_KEY = "keepAwakeSessionEnd";

export type KeepAwakeSession =
  | { active: false }
  /** `end` is absent for a session with no time limit. */
  | { active: true; end?: Date };

/**
 * The manual Keep Awake session Vorssaint has recorded: a dictionary whose
 * `end` is seconds since 2001-01-01, with 0 meaning "until turned off". The
 * record is removed when a session ends. A session started by an automation
 * rule (power, display, running app) is not recorded, so "inactive" here means
 * "no manual session".
 */
export function readKeepAwakeSession(
  defaults: VorssaintDefaults,
  now: Date = new Date(),
): KeepAwakeSession {
  const record = defaults[KEEP_AWAKE_SESSION_KEY];
  if (typeof record !== "object" || record === null || Array.isArray(record)) {
    return { active: false };
  }
  const stored = (record as Record<string, unknown>).end;
  if (typeof stored !== "number" || !Number.isFinite(stored) || stored < 0) {
    return { active: false };
  }
  if (stored === 0) return { active: true };

  const end = new Date((stored + COCOA_EPOCH_OFFSET_SECONDS) * 1000);
  return end.getTime() > now.getTime()
    ? { active: true, end }
    : { active: false };
}

export function sameSession(a: KeepAwakeSession, b: KeepAwakeSession): boolean {
  if (!a.active || !b.active) return a.active === b.active;
  return a.end?.getTime() === b.end?.getTime();
}

/** The text of the confirmation shown after a toggle. */
export function describeSession(session: KeepAwakeSession): string {
  if (!session.active) return "Keep Awake Off";
  if (!session.end) return "Keep Awake On";
  const time = session.end.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `Keep Awake On Until ${time}`;
}
