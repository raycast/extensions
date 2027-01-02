// Mint Insights (Yukun approved the pictures on 2026-12-30: "开始做", then "左 1/3 可以进行一些…granular 的一些操作"): a list
// of what this Mac shows, each row with one step on it. What came back by itself, what each AI tool added this week, and
// memory. Every figure is one Mint
// recorded or the one another command shows for the same thing. Pure: `insights-read.ts` reads the files and asks Mint.

import { agentsTotal, isWorth } from "./agents-model";
import type { AgentsAnswer } from "./agents-model";
import { daysBefore, localDay } from "./growth-history";
import type { Pile } from "./mint-panes";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

// ---------------------------------------------------------------------------
// What came back by itself.
// ---------------------------------------------------------------------------

/** How it came back: stored smaller (nothing deleted), deleted because apps make it again, or by the person's own rule. */
export type Way = "smaller" | "again" | "yours";
export type CareRun = { at: number; bytes: number; way: Way };

/** Auto Care's runs in Mint's own history (`disk-clean-history.json`); what the person ran themselves is not one. */
export function parseCareRuns(json: unknown): CareRun[] {
  if (!Array.isArray(json)) return [];
  const runs: CareRun[] = [];
  for (const raw of json as Array<Record<string, unknown> | null>) {
    const bucket = raw?.autoCareBucket;
    const at = typeof raw?.date === "string" ? Date.parse(raw.date) : NaN;
    const bytes = raw?.freedBytes;
    if (typeof bucket !== "string" || !Number.isFinite(at) || typeof bytes !== "number" || !(bytes > 0)) continue;
    runs.push({ at, bytes, way: bucket === "optimizable" ? "smaller" : bucket === "rebuildable" ? "again" : "yours" });
  }
  return runs;
}

export type HourTotals = Record<Way, number>;
export type CareDay = {
  /** Twenty-four hours of the clock, local, from midnight: what came back in each. */
  hours: HourTotals[];
  totals: HourTotals;
  bytes: number;
  /** One day back, or seven when nothing came back in the last one. */
  days: 1 | 7;
  /** The hour with the most, and how much. */
  most?: { hour: number; bytes: number };
};

/** The last day by the hour; when nothing came back in it, the last seven, each hour of the clock added up. */
export function careDay(runs: CareRun[], now: number): CareDay {
  const over = (days: 1 | 7): CareDay => {
    const hours = Array.from({ length: 24 }, (): HourTotals => ({ smaller: 0, again: 0, yours: 0 }));
    const totals: HourTotals = { smaller: 0, again: 0, yours: 0 };
    for (const run of runs) {
      if (run.at > now || run.at <= now - days * DAY_MS) continue;
      hours[new Date(run.at).getHours()][run.way] += run.bytes;
      totals[run.way] += run.bytes;
    }
    const sums = hours.map((hour) => hour.smaller + hour.again + hour.yours);
    const bytes = sums.reduce((sum, value) => sum + value, 0);
    const most = Math.max(...sums);
    return { hours, totals, bytes, days, most: most > 0 ? { hour: sums.indexOf(most), bytes: most } : undefined };
  };
  const day = over(1);
  return isWorth(day.bytes) ? day : over(7);
}

/** "3 AM", "Noon", "Midnight": an hour of the clock. */
export function hourName(hour: number): string {
  if (hour === 0) return "Midnight";
  if (hour === 12) return "Noon";
  return `${hour % 12} ${hour < 12 ? "AM" : "PM"}`;
}

// ---------------------------------------------------------------------------
// This week.
// ---------------------------------------------------------------------------

export type Week = {
  tool: string;
  title: string;
  /** What the tool added since `from`, and what the other AI tools that grew added. */
  added: number;
  others: number;
  /** What can come back from it now, and how: Optimizable first, as AI Agents offers it. */
  ready?: { bytes: number; way: Exclude<Way, "yours"> };
  from: number;
  at: number;
};

/**
 * "Ready now" once ↵ has run here: what is left of it and what came back, until Mint has looked again since. The toast
 * that says it is gone in 3 s and left "—" behind it (the walk of 12-31).
 */
export function afterGetBack(
  ready: { smaller?: number; at?: number },
  end: { at: number; bytes: number; left?: number; held: boolean } | undefined,
): { smaller?: number; at?: number; back?: number; held: boolean } {
  const { smaller, at } = ready;
  if (!end || (at !== undefined && at > end.at)) return { smaller, at, held: false };
  return { smaller: end.left, at: end.at, back: end.bytes > 0 ? end.bytes : undefined, held: end.held };
}

/**
 * The AI tools that grew this week, those with something to get back first, the most grown first in each. Their figures
 * are AI Agents' own (`agent.week`, `back`, `safe`), so ↵ opens on the same numbers.
 */
export function weeksOf(answer: AgentsAnswer | undefined): Week[] {
  if (!answer || answer.weekFrom === undefined) return [];
  const from = answer.weekFrom;
  const tools = answer.agents.filter((agent) => agent.kind === "agent");
  const all = agentsTotal(tools).grew ?? 0;
  return tools
    .filter((agent) => agent.week !== undefined && isWorth(agent.week))
    .map((agent): Week => {
      const way = isWorth(agent.back) ? "smaller" : isWorth(agent.safe) ? "again" : undefined;
      return {
        tool: agent.tool,
        title: agent.title,
        added: agent.week!,
        others: all - agent.week!,
        ready: way && { bytes: way === "smaller" ? agent.back : agent.safe, way },
        from,
        at: answer.at,
      };
    })
    .sort((a, b) => Number(Boolean(b.ready)) - Number(Boolean(a.ready)) || b.added - a.added);
}

// ---------------------------------------------------------------------------
// Memory.
// ---------------------------------------------------------------------------

/** Days of memory drawn: the record keeps each day's highest. */
export const MEMORY_DAYS = 30;
export type MemoryDay = { day: number; share: number };

/** Each day's highest memory use (`care-days.json`, `mp`), for the last `MEMORY_DAYS` days; a day Mint did not run has none. */
export function memoryDays(json: unknown, now: number): MemoryDay[] {
  const days = (json as { days?: Record<string, { mp?: unknown }> } | null | undefined)?.days;
  if (!days || typeof days !== "object") return [];
  const from = daysBefore(localDay(now), MEMORY_DAYS - 1);
  return Object.entries(days)
    .flatMap(([name, value]) => {
      const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(name);
      const share = value?.mp;
      if (!parts || typeof share !== "number" || !(share > 0 && share <= 1)) return [];
      const day = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])).getTime();
      return day >= from && day <= now ? [{ day, share }] : [];
    })
    .sort((a, b) => a.day - b.day);
}

export type IdleApp = { id: string; name: string; bytes: number };
export type MemoryNow = { used: number; total: number; idle: { bytes: number; apps: IdleApp[] } };
export function memoryNow(
  scan: { usedBytes?: number | null; totalBytes?: number | null } | undefined,
  piles: Pile[],
): MemoryNow | undefined {
  if (!scan?.usedBytes || !scan.totalBytes) return undefined;
  // The ones Free Memory starts with chosen: an idle app Mint leaves running is not counted.
  const apps = (piles.find((pile) => pile.key === "idle")?.apps ?? []).filter((app) => app.selectable);
  return {
    used: scan.usedBytes,
    total: scan.totalBytes,
    idle: {
      bytes: apps.reduce((sum, app) => sum + app.size, 0),
      apps: apps.map((app) => ({ id: app.id, name: app.name, bytes: app.size })).sort((a, b) => b.bytes - a.bytes),
    },
  };
}

/**
 * Whether Mint speaks up before an app takes all of the memory (Mint 1.3, `guard-mode.json`, and `alive.json`, which it
 * writes while it watches). Only said when it is on and was there in the last ten minutes.
 */
export function guardWatches(mode: unknown, alive: unknown, now: number): boolean {
  const { exhaustion, mode: how } = (mode ?? {}) as { exhaustion?: unknown; mode?: unknown };
  const at = (alive as { aliveMs?: unknown } | null | undefined)?.aliveMs;
  return exhaustion === true && how !== "off" && typeof at === "number" && now - at >= 0 && now - at < 10 * 60_000;
}
