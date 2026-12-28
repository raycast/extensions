// The last couple of minutes of readings, kept in memory for the charts and for judging sustained load. Pure.
import { type Snapshot, valueOf } from "./snapshot";

export type Point = { at: number; value: number };
export type Track =
  | "cpu"
  | "gpu"
  | "memory"
  | "read"
  | "write"
  | "rx"
  | "tx"
  | "systemWatts"
  | "cpuWatts"
  | "gpuWatts"
  | "cpuTemp"
  | "gpuTemp";
export type History = Partial<Record<Track, Point[]>>;

/** One minute on screen, the delay charts run behind, and one reading past the left edge. */
const KEEP_MS = 75_000;

export function hottest(s: Snapshot, group: "cpu" | "gpu"): number | undefined {
  const all = (valueOf(s.temperatures) ?? []).filter((t) => t.group === group).map((t) => t.celsius);
  const fromGpu = group === "gpu" ? (valueOf(s.gpus) ?? []).flatMap((g) => g.celsius ?? []) : [];
  return all.length + fromGpu.length ? Math.max(...all, ...fromGpu) : undefined;
}

/** The busiest GPU, when a machine has several. */
export const gpuUsage = (s: Snapshot): number | undefined => {
  const all = (valueOf(s.gpus) ?? []).flatMap((g) => g.usage ?? []);
  return all.length ? Math.max(...all) : undefined;
};

export function readingsOf(s: Snapshot): Partial<Record<Track, number>> {
  const memory = valueOf(s.memory);
  const disk = valueOf(s.diskIo);
  const net = valueOf(s.net);
  const power = valueOf(s.power);
  return {
    cpu: valueOf(s.cpu)?.usage,
    gpu: gpuUsage(s),
    memory: memory && (memory.used / memory.total) * 100,
    read: disk?.read,
    write: disk?.write,
    rx: net?.rx,
    tx: net?.tx,
    systemWatts: power?.systemWatts,
    cpuWatts: power?.cpuWatts,
    gpuWatts: power?.gpuWatts,
    cpuTemp: hottest(s, "cpu"),
    gpuTemp: hottest(s, "gpu"),
  };
}

/** Adds one snapshot. Returns a new object, so React sees the change. */
export function record(h: History, s: Snapshot): History {
  const out: History = {};
  const now = readingsOf(s);
  for (const track of new Set([...Object.keys(h), ...Object.keys(now)]) as Set<Track>) {
    const kept = (h[track] ?? []).filter((p) => p.at > s.receivedAt - KEEP_MS && p.at < s.receivedAt);
    const value = now[track];
    if (value !== undefined) kept.push({ at: s.receivedAt, value });
    if (kept.length) out[track] = kept;
  }
  return out;
}

/** Mean over the last `ms`, or nothing until there are readings from most of that time. */
export function sustained(points: Point[] | undefined, ms: number): number | undefined {
  if (!points?.length) return undefined;
  const end = points[points.length - 1].at;
  const recent = points.filter((p) => p.at >= end - ms);
  if (end - recent[0].at < ms * 0.8) return undefined;
  return recent.reduce((t, p) => t + p.value, 0) / recent.length;
}
