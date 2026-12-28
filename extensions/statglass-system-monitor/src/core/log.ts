// One line per minute and machine, kept for a week: how it is written, read and summed up for a chart. Pure.
import { mainVolume } from "../alerts/problems";
import { hottest, gpuUsage } from "./history";
import { type Snapshot, valueOf } from "./snapshot";

/** The order is the file format: new ones go at the end. */
export const LOG_KEYS = ["cpu", "memory", "gpu", "temperature", "disk", "rx", "tx", "watts", "battery"] as const;
export type LogKey = (typeof LOG_KEYS)[number];
export type LogRow = { at: number } & Partial<Record<LogKey, number>>;

export const KEEP_MS = 7 * 24 * 3600_000;

export function logRow(s: Snapshot): LogRow {
  const memory = valueOf(s.memory);
  const disk = mainVolume(valueOf(s.volumes));
  const net = valueOf(s.net);
  return {
    at: s.receivedAt,
    cpu: valueOf(s.cpu)?.usage,
    memory: memory && (memory.used / memory.total) * 100,
    gpu: gpuUsage(s),
    temperature: hottest(s, "cpu"),
    disk: disk && (disk.used / disk.total) * 100,
    rx: net?.rx,
    tx: net?.tx,
    watts: valueOf(s.power)?.systemWatts,
    battery: valueOf(s.battery)?.percent,
  };
}

const short = (v: number | undefined) =>
  v === undefined || !Number.isFinite(v) ? "" : String(v >= 1000 ? Math.round(v) : Math.round(v * 10) / 10);

/** Seconds since 1970, then the values. An empty one was not read. */
export const formatRow = (r: LogRow) =>
  [Math.round(r.at / 1000), ...LOG_KEYS.map((k) => short(r[k]))].join(",").replace(/,+$/, "");

/** Rows from `since` on. Skips lines that were cut short, such as by a full disk. */
export function parseRows(text: string, since = 0): LogRow[] {
  const out: LogRow[] = [];
  for (const line of text.split("\n")) {
    const at = Number(line.slice(0, 10)) * 1000;
    if (!(at >= since) || line[10] !== ",") continue;
    const row: LogRow = { at };
    line
      .slice(11)
      .split(",")
      .forEach((v, i) => {
        const n = v === "" ? NaN : Number(v);
        if (Number.isFinite(n) && LOG_KEYS[i]) row[LOG_KEYS[i]] = n;
      });
    out.push(row);
  }
  return out;
}

export type Slot = { mean: number; max: number } | undefined;
export type Summary = { slots: Slot[]; mean: number; max: number; maxAt: number };

/** Sums one value up into `count` equal slots. A slot without readings stays empty: the Mac was asleep or not watching. */
export function summarize(rows: LogRow[], key: LogKey, from: number, to: number, count: number): Summary | undefined {
  const sums = Array.from({ length: count }, () => ({ total: 0, n: 0, max: -Infinity }));
  let [total, n, max, maxAt] = [0, 0, -Infinity, from];
  for (const r of rows) {
    const v = r[key];
    if (v === undefined || r.at < from || r.at > to) continue;
    const slot = sums[Math.min(count - 1, Math.floor(((r.at - from) / (to - from)) * count))];
    slot.total += v;
    slot.n++;
    slot.max = Math.max(slot.max, v);
    total += v;
    n++;
    if (v > max) [max, maxAt] = [v, r.at];
  }
  if (!n) return undefined;
  return {
    slots: sums.map((s) => (s.n ? { mean: s.total / s.n, max: s.max } : undefined)),
    mean: total / n,
    max,
    maxAt,
  };
}
