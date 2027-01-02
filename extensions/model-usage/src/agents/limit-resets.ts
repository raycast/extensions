/**
 * "Limit Resets": manual rate-limit resets a provider grants (Claude, Codex). Shown as
 * "N available", coloured by how soon the next one expires. Pure — runs under `node --test`.
 */

import { formatDuration } from "./format.ts";

export type ResetTone = "critical" | "warning";

const HOUR_MS = 60 * 60 * 1000;
const CRITICAL_MS = 48 * HOUR_MS;
const WARNING_MS = 7 * 24 * HOUR_MS;

/** Expiry times (one per available reset) that haven't passed, soonest first. */
export function activeResetExpiries(expiries: readonly string[], now: number = Date.now()): Date[] {
  return expiries
    .map((value) => parseExpiry(value))
    .filter((date): date is Date => date !== null && date.getTime() > now)
    .sort((a, b) => a.getTime() - b.getTime());
}

/** Red when the soonest reset expires within 48 hours, orange within a week. */
export function resetTone(expiries: readonly string[], now: number = Date.now()): ResetTone | undefined {
  const [soonest] = activeResetExpiries(expiries, now);
  if (!soonest) return undefined;
  const left = soonest.getTime() - now;
  if (left <= CRITICAL_MS) return "critical";
  if (left <= WARNING_MS) return "warning";
  return undefined;
}

/** Countdown to the soonest expiring reset, e.g. "1d 14h"; undefined when none is pending. */
export function nextResetCountdown(expiries: readonly string[], now: number = Date.now()): string | undefined {
  const [soonest] = activeResetExpiries(expiries, now);
  return soonest ? formatDuration(Math.floor((soonest.getTime() - now) / 1000)) : undefined;
}

export function formatResetCount(count: number): string {
  return `${count} available`;
}

function parseExpiry(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const number = Number(trimmed);
    // Seconds below 1e10, milliseconds above.
    return new Date(number < 1e10 ? number * 1000 : number);
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Compact token count: 16_600_000 → "16.6M tokens", 1_000_000_000 → "1B tokens". */
export function formatTokenCount(tokens: number): string {
  const formatted = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(tokens);
  return `${formatted} tokens`;
}
