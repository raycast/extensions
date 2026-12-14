import { Advice, band, formatSpan, Reading, runOutAdvice, Window } from "./snapshot";

/**
 * What the widgets share about a window: the two a card has room for, in the app's short names
 * (its own widgets say `5h` and `7d`), and how each one's reset, forecast and colour read.
 */
export const WINDOWS = [
  { key: "fiveHour", label: "5h", span: 5 * 3600 },
  { key: "sevenDay", label: "7d", span: 7 * 86400 },
] as const;

export type WindowName = (typeof WINDOWS)[number]["key"];

export type Tone = "low" | "mid" | "high";

/** Lancetta's band for what is used; a refusal is red whatever the percentages say. */
export const toneOf = (reading: Reading, used: number | null): Tone | undefined =>
  reading.blocked ? "high" : used === null ? undefined : band(used);

/** `Read 16m ago.`: how old a reading is, once it is stale. */
export const readAgo = (reading: Reading, now: number) => `Read ${formatSpan(now - reading.observedAt)} ago.`;

/**
 * When the window runs out at the current pace, by Lancetta's own advice, never a projection
 * worked out here; only a time strictly between now and the window's reset counts.
 */
export function runOutAt(advice: Advice[], agent: string, key: WindowName, window: Window, now: number): number | null {
  const at = runOutAdvice(advice, agent, key)?.at;
  return at && window.resetsAt && at > now && at < window.resetsAt ? at : null;
}

const timeOf = (at: Date) => at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const weekdayOf = (at: Date) => at.toLocaleDateString(undefined, { weekday: "short" });
const sameDay = (at: Date, now: number) => new Date(now * 1000).toDateString() === at.toDateString();

/** `18:30` today, `Fri 08:02` on another day: a moment within the coming week. */
export function whenLabel(epoch: number, now: number): string {
  const at = new Date(epoch * 1000);
  return sameDay(at, now) ? timeOf(at) : `${weekdayOf(at)} ${timeOf(at)}`;
}

/**
 * A 5-hour window always resets within the next five hours, so its time alone is unambiguous even
 * past midnight (`resets 01:00`, not `resets Sun`); the week gives its weekday unless it is today.
 */
export function resetLabel(resetsAt: number, now: number, key: WindowName): string {
  return resetsAt <= now ? "reset due" : `resets ${resetTime(resetsAt, now, key)}`;
}

/** The reset alone, for where space is short: the 5-hour window and a reset today by the time, a later one by the day. */
export function resetTime(resetsAt: number, now: number, key: WindowName): string {
  const at = new Date(resetsAt * 1000);
  return key === "fiveHour" || sameDay(at, now) ? timeOf(at) : weekdayOf(at);
}
