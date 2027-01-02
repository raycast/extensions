/**
 * Display formatting for the PeakTock Today card (design B2, trend rows).
 * Pure functions, so the tests cover them without Raycast.
 */

/** Trend colors from `TrendComparisonLabel` in the PeakTock Teal theme. */
export const TREND_UP_COLOR = "#38B2AC";
export const TREND_DOWN_COLOR = "#ED8936";
/** Accuracy row checkmark tint. */
export const ACCURACY_ICON_COLOR = "#38B2AC";

/** Same placeholder as `OverviewContract.missingValuePlaceholder` in the app. */
export const MISSING_VALUE = "--";

export type Trend = {
  direction: "up" | "down";
  /** Accessory text with its arrow, such as `↗ 6% vs 7d`. */
  text: string;
  color: string;
};

/**
 * A UTC date at noon for a calendar date. `setUTCFullYear` keeps years 0 to 99 as
 * written; `Date.UTC` would read them as 1900 to 1999.
 */
export function utcNoon(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(12, 0, 0, 0);
  return date;
}

const integerFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return (Math.sign(value) * Math.round(Math.abs(value) * factor)) / factor;
}

/**
 * Direction and color follow the sign of the raw, unrounded delta, as the app does
 * with `delta >= 0` (OverviewMetricFormulas.swift). Only the number shown is rounded,
 * so a small fall reads as down even when it rounds to zero: `↘ 0% vs 7d`.
 */
function makeTrend(rawDelta: number, magnitude: string): Trend {
  return rawDelta >= 0
    ? { direction: "up", text: `↗ ${magnitude}`, color: TREND_UP_COLOR }
    : { direction: "down", text: `↘ ${magnitude}`, color: TREND_DOWN_COLOR };
}

export function formatWpmTitle(wpm: number | null): string {
  return `${wpm === null ? MISSING_VALUE : integerFormat.format(Math.round(wpm))} WPM`;
}

export function formatWordsTitle(words: number | null): string {
  return words === null ? MISSING_VALUE : integerFormat.format(Math.round(words));
}

export function formatAccuracyTitle(accuracy: number | null): string {
  return accuracy === null ? MISSING_VALUE : `${roundTo(accuracy, 1).toFixed(1)}%`;
}

/**
 * WPM trend as a whole-number percent of the 7-day average, such as `↗ 6% vs 7d`.
 * Hidden (`null`) when today's WPM or the baseline is unavailable, or the baseline is 0.
 */
export function wpmTrend(wpm: number | null, wpmAvg7d: number | null): Trend | null {
  if (wpm === null || wpmAvg7d === null || wpmAvg7d <= 0) return null;
  const percent = ((wpm - wpmAvg7d) / wpmAvg7d) * 100;
  return makeTrend(percent, `${integerFormat.format(Math.abs(roundTo(percent, 0)))}% vs 7d`);
}

/**
 * Accuracy trend in percentage points against the 7-day average, such as `↘ 0.4 pts`.
 * Hidden (`null`) when today's accuracy or the baseline is unavailable.
 */
export function accuracyTrend(accuracy: number | null, accuracyAvg7d: number | null): Trend | null {
  if (accuracy === null || accuracyAvg7d === null) return null;
  const points = accuracy - accuracyAvg7d;
  return makeTrend(points, `${Math.abs(roundTo(points, 1)).toFixed(1)} pts`);
}

/** `Daily avg 1,020`, or `null` to hide the accessory when there is no baseline. */
export function wordsDailyAvgText(wordsDailyAvg: number | null): string | null {
  return wordsDailyAvg === null ? null : `Daily avg ${integerFormat.format(Math.round(wordsDailyAvg))}`;
}

/**
 * Tooltip with the stats date and the exact update time, such as
 * `Wed, 10 Dec 2026 · updated 14:32:05`. Formatted in the summary's time zone.
 */
export function updatedTooltip(date: string, generatedAt: number, timeZone: string, locale?: string): string {
  const [year, month, day] = date.split("-").map(Number);
  // Noon UTC keeps the calendar date stable in every time zone.
  const dateText = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(utcNoon(year, month, day));
  const timeText = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(generatedAt));
  return `${dateText} · updated ${timeText}`;
}
