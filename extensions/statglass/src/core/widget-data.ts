// What the Root Search widgets show. Pure.
import type { Problem } from "../alerts/problems";
import type { Level } from "../charts/theme";
import { percent } from "./format";
import type { LogKey, LogRow } from "./log";
import type { Snapshot } from "./snapshot";
import { valueOf } from "./snapshot";

export const HOUR_MS = 3600_000;
/** A hole longer than this breaks the line: the Mac slept, or nothing was recording. */
const HOLE_MS = 5 * 60_000;

export type WidgetKey = Exclude<LogKey, "watts">;

/** The four charts of each Live Stats setting, most important first, as narrow cards show fewer. */
export const WIDGET_KEYS: Record<"usage" | "network" | "health" | "laptop", WidgetKey[]> = {
  usage: ["cpu", "memory", "gpu", "rx"],
  network: ["cpu", "memory", "rx", "tx"],
  health: ["cpu", "memory", "temperature", "disk"],
  laptop: ["cpu", "memory", "temperature", "battery"],
};
export type WidgetPoint = { time: number; value: number | null };

/** The last hour of one value, ending with the current reading. */
export function hourOf(rows: LogRow[], key: WidgetKey, now: number, live?: number): WidgetPoint[] {
  const seen = rows
    .filter((r) => r.at > now - HOUR_MS && r.at < now)
    .flatMap((r) => (r[key] === undefined ? [] : [{ time: r.at, value: r[key] as number }]))
    .sort((a, b) => a.time - b.time);
  if (live !== undefined) seen.push({ time: now, value: live });
  return seen.flatMap((p, i): WidgetPoint[] =>
    i && p.time - seen[i - 1].time > HOLE_MS ? [{ time: seen[i - 1].time + 1, value: null }, p] : [p],
  );
}

/** The widget's own readings, for when the background check is off. One a minute, for an hour. */
export function keepRow(own: LogRow[], row: LogRow): LogRow[] {
  const last = own[own.length - 1];
  if (last && row.at >= last.at && row.at - last.at < 45_000) return own;
  return [...own.filter((r) => r.at > row.at - HOUR_MS && r.at < row.at), row];
}

export type MachineLine = { text: string; note?: string; level: Level };

/** As many rows as a widget shows. */
export const WIDGET_ROWS = 12;
const CONCERN: Record<Level, number> = { critical: 0, high: 1, normal: 2 };

/** Machines in trouble first, the worst at the top, the rest in the user's order; no more than the widget shows. */
export const byConcern = <T extends { level: Level }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => CONCERN[a.level] - CONCERN[b.level]).slice(0, WIDGET_ROWS);
/** The check runs every minute, and asks a machine that is away every five. */
export const OLD_MS = 12 * 60_000;

/** How long ago, in whole minutes: "<1m ago", "4m ago", "2h ago". */
export function ago(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "<1m ago";
  return minutes < 120 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`;
}

/** A machine's name short enough to leave room for a chart's title. */
export const shortName = (name: string, most = 12) => (name.length > most ? `${name.slice(0, most - 1)}…` : name);

/** Why Live Stats has no charts for a remote machine, or nothing when it can draw them. */
export type RemoteGap = { title: string; subtitle: string; start?: true };
export function remoteGap(o: {
  name: string;
  off: boolean;
  at?: number;
  failure?: { title: string };
  now: number;
}): RemoteGap | undefined {
  if (o.off) return { title: "Background check is off", subtitle: "Press Return to check every minute", start: true };
  if (o.at === undefined)
    return {
      title: `${shortName(o.name, 10)} not checked yet`,
      subtitle: "Press Return to check every minute",
      start: true,
    };
  if (o.now - o.at > OLD_MS)
    return { title: `${shortName(o.name, 12)} check is old`, subtitle: `Last checked ${ago(o.now - o.at)}` };
  if (o.failure)
    return { title: `${shortName(o.name, 10)}: ${o.failure.title}`, subtitle: `Checked ${ago(o.now - o.at)}` };
  return undefined;
}

/** One machine in a few words: what is wrong, or else how busy it is. */
export function machineLine(o: {
  at?: number;
  snapshot?: Snapshot;
  failure?: { title: string };
  problems: Problem[];
  now: number;
}): MachineLine {
  if (o.at === undefined) return { text: "Not checked yet", level: "normal" };
  if (o.now - o.at > OLD_MS) return { text: "No recent check", level: "normal" };
  if (o.failure) return { text: o.failure.title, level: "high" };
  const cpu = valueOf(o.snapshot?.cpu);
  const memory = valueOf(o.snapshot?.memory);
  const figures = [
    cpu && `CPU ${percent(cpu.usage)}`,
    memory && `Memory ${percent((memory.used / memory.total) * 100)}`,
  ]
    .filter(Boolean)
    .join(", ");
  const [worst] = o.problems;
  return worst
    ? { text: worst.title, note: worst.detail, level: worst.level }
    : { text: figures || "Nothing reported", level: "normal" };
}
