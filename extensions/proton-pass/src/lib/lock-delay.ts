/** The delays offered, in seconds: pass-cli takes 30 to 900. */
const DELAYS = [30, 60, 120, 300, 600, 900];

/** pass-cli's own default. */
export const DEFAULT_LOCK_DELAY = 300;

/** E.g. "30 seconds" or "5 minutes". */
export function delayLabel(seconds: number): string {
  if (seconds < 60 || seconds % 60 !== 0) return `${seconds} seconds`;
  return seconds === 60 ? "1 minute" : `${seconds / 60} minutes`;
}

/** With the current one too, which can be any other when it was set in a terminal. */
export function delayChoices(current: number = DEFAULT_LOCK_DELAY): number[] {
  return [...new Set([...DELAYS, current])].sort((a, b) => a - b);
}
