export const SNOOZE_MINUTES_DEFAULT = 15;
export const SNOOZE_MINUTES_MIN = 1;
export const SNOOZE_MINUTES_MAX = 60;
export const SNOOZE_HARD_STOP_MINUTES = 60;

export function clampedSnoozeMinutes(value: number): number {
  if (!Number.isFinite(value)) {
    return SNOOZE_MINUTES_DEFAULT;
  }

  return Math.min(Math.max(Math.trunc(value), SNOOZE_MINUTES_MIN), SNOOZE_MINUTES_MAX);
}
