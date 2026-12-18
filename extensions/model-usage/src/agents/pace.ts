import { formatDuration, parseDate } from "./format.ts";
import type { UsageCardRow } from "./usage-card.ts";

const HOUR = 3600000;
const DAY = 24 * HOUR;
const BUCKET = 5 * 60000;
export interface Meter {
  label: string;
  remaining: number;
  reset?: number;
  unit?: "USD" | "GiB";
}
export interface Observation {
  identity?: string | null;
  meters: Meter[];
  rows?: UsageCardRow[];
}

export function meter(label: string, remaining: number, reset?: string | null): Meter {
  return { label, remaining, reset: reset ? parseDate(reset)?.getTime() : undefined };
}

type Point = [at: number, remaining: number, reset: number | null];
export type History = Record<string, Point[]>;

function pointsOf(value: unknown, now: number): Point[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (p): p is Point =>
      Array.isArray(p) &&
      p.length === 3 &&
      Number.isFinite(p[0]) &&
      p[0] > now - 8 * DAY &&
      p[0] < now &&
      Number.isFinite(p[1]) &&
      (p[2] === null || Number.isFinite(p[2])),
  );
}

function forecast(m: Meter, samples: Point[], now: number): UsageCardRow {
  const row: UsageCardRow = { group: "Usage pace", label: m.label + " pace", value: "Learning pace…" };
  if (m.remaining <= 0) return { ...row, value: "Exhausted", tone: "critical" };
  if (m.reset && m.reset <= now) return { ...row, value: "Reset due" };
  // Never span a refill, a reset or a large gap between observations.
  let first = samples.length - 1;
  while (first > 0) {
    const [at, left, reset] = samples[first - 1];
    const next = samples[first];
    if (
      now - at > 6 * HOUR ||
      next[0] - at > 2 * HOUR ||
      left < next[1] ||
      (reset !== null && (reset <= now || (m.reset && Math.abs(reset - m.reset) > 120000)))
    )
      break;
    first--;
  }
  const [at, left] = samples[first];
  if (samples.length - first < 3 || now - at < HOUR / 4) return row;
  const rate = ((left - m.remaining) * HOUR) / (now - at);
  if (rate <= 0) return { ...row, value: "No recent use" };
  const eta = (m.remaining / rate) * HOUR;
  const points = Number(rate.toPrecision(2));
  const speed = m.unit === "USD" ? (rate < 0.01 ? "<$0.01" : "$" + rate.toFixed(2)) : points + "%";
  const risk = m.reset && now + eta < m.reset;
  // The rate sits in the value column and the time until empty in the reset column, under an "Empty in"
  // heading; amber marks the case where it comes before the quota resets.
  const empty = eta > 30 * DAY ? "30d+" : "~" + formatDuration(Math.max(1, Math.round(eta / 1000)));
  return { ...row, value: speed + "/h", meta: empty, ...(risk && { tone: "warning" as const }) };
}

/** Five-minute buckets keep at most eight days. A cached read never adds a point. */
export function updateHistory(
  previous: History,
  meters: Meter[],
  now: number,
): { history: History; rows: UsageCardRow[] } {
  const history: History = Object.create(null);
  const pace: UsageCardRow[] = [];
  const changes: UsageCardRow[] = [];
  for (const m of meters) {
    if (!Number.isFinite(m.remaining)) continue;
    const key = JSON.stringify([m.label, m.unit]);
    const points = pointsOf(previous?.[key], now);
    const latest = points.at(-1);
    const unchanged =
      latest && now - latest[0] < BUCKET && latest[1] === m.remaining && latest[2] === (m.reset ?? null);
    if (!unchanged) {
      if (latest && Math.floor(latest[0] / BUCKET) === Math.floor(now / BUCKET)) points.pop();
      points.push([now, m.remaining, m.reset ?? null]);
    }
    history[key] = points;
    if (m.unit !== "GiB") pace.push(forecast(m, points, now));
    for (const days of [1, 7]) {
      const target = now - days * DAY;
      const prior = points.reduce<Point | undefined>(
        (best, p) => (!best || Math.abs(p[0] - target) < Math.abs(best[0] - target) ? p : best),
        undefined,
      );
      if (!prior || Math.abs(prior[0] - target) > HOUR) continue;
      const change = m.remaining - prior[1];
      const delta =
        (change > 0 ? "+" : change < 0 ? "−" : "") +
        (m.unit === "USD" ? "$" : "") +
        Number(Math.abs(change).toFixed(2)) +
        (m.unit === "USD" ? "" : m.unit === "GiB" ? " GiB" : "%");
      changes.push({
        group: "Change in balance or capacity",
        label: m.label + " vs " + (days === 1 ? "yesterday" : "last week"),
        value: delta,
      });
    }
  }
  return { history, rows: [...pace, ...changes] };
}
