// Bytes in and out per day, from the interfaces' own counters, which keep counting while nothing reads them. Pure.
import type { NetCounter } from "./snapshot";

export type Bytes = { rx: number; tx: number };
export type Traffic = {
  /** The counters at the last check, by interface. */
  last?: { at: number; counters: Record<string, Bytes> };
  /** By local day, "2026-12-16". */
  days: Record<string, Bytes>;
};

/** A year and a month, so last year's month is still there to compare. */
const KEEP_DAYS = 400;

export const dayOf = (at: number) => {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

/**
 * Adds what each interface moved since the last check to today. An interface seen for the first time, or one whose
 * counter went down (the machine restarted), only sets where to count from: its earlier bytes are unknown.
 */
export function addTraffic(t: Traffic | undefined, counters: NetCounter[], at: number): Traffic {
  const before = t?.last?.at !== undefined && at > t.last.at ? t.last.counters : {};
  let rx = 0;
  let tx = 0;
  for (const c of counters) {
    const old = before[c.iface];
    if (!old) continue;
    if (c.rx >= old.rx) rx += c.rx - old.rx;
    if (c.tx >= old.tx) tx += c.tx - old.tx;
  }
  const day = dayOf(at);
  const days = { ...(t?.days ?? {}) };
  const today = days[day] ?? { rx: 0, tx: 0 };
  days[day] = { rx: today.rx + rx, tx: today.tx + tx };
  const oldest = dayOf(at - KEEP_DAYS * 86_400_000);
  for (const d of Object.keys(days)) if (d < oldest) delete days[d];
  return { last: { at, counters: Object.fromEntries(counters.map((c) => [c.iface, { rx: c.rx, tx: c.tx }])) }, days };
}

export type TrafficTotals = { today: Bytes; month: Bytes; lastMonth: Bytes; since: string };

/** Undefined until a day has been counted. */
export function trafficTotals(t: Traffic | undefined, now: number): TrafficTotals | undefined {
  const days = Object.keys(t?.days ?? {}).sort();
  if (!t || !days.length) return undefined;
  const today = dayOf(now);
  const month = today.slice(0, 7);
  const d = new Date(now);
  const previous = dayOf(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()).slice(0, 7);
  const sum = (match: (day: string) => boolean) =>
    days.filter(match).reduce((s, day) => ({ rx: s.rx + t.days[day].rx, tx: s.tx + t.days[day].tx }), { rx: 0, tx: 0 });
  return {
    today: sum((day) => day === today),
    month: sum((day) => day.startsWith(month)),
    lastMonth: sum((day) => day.startsWith(previous)),
    since: days[0],
  };
}
