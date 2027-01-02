/**
 * Providers report quotas as the share remaining. The global "Percentage Display" preference can
 * flip every quota percentage to the share used (100 − remaining) instead; money, credits and
 * balances are never flipped. No @raycast/api here, so this stays testable under `node --test`;
 * the preference is read by `getPercentageDisplayMode()` in agents/ui.tsx.
 */

export type PercentageDisplayMode = "used" | "remaining";

/** 100 − remaining, kept within 0–100 and rounded to 4 places so 100 − 66.6 reads 33.4. */
function usedFromRemaining(remaining: number): number {
  const clamped = Math.min(100, Math.max(0, 100 - remaining));
  return Number(clamped.toFixed(4));
}

/** The number to show for a remaining percentage in the given mode. */
export function toDisplayPercent(remaining: number, mode: PercentageDisplayMode): number {
  return mode === "used" ? usedFromRemaining(remaining) : remaining;
}

/** "58% remaining" or "42% used"; pass `formatNumber` to control the number, e.g. `(v) => v.toFixed(1)`. */
export function formatPercentDisplay(
  remaining: number,
  shownAs: PercentageDisplayMode,
  formatNumber: (n: number) => string = String,
): string {
  const shown = formatNumber(toDisplayPercent(remaining, shownAs));
  return `${shown}% ${shownAs}`;
}
