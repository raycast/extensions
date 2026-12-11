import { Cache } from "@raycast/api";
import { createHash } from "node:crypto";
import type { WidgetReading } from "./power-flow-stats";

export const SAMPLE_INTERVAL = 5 * 60_000;
const SLOTS = 12;
const history = new Cache({ namespace: "widget-trends-v1" });

type Sample = { at: number; values: Record<string, number> };

function readSlot(key: string): Sample | undefined {
  try {
    const raw = history.get(key);
    if (!raw) return;
    const sample = JSON.parse(raw);
    if (Number.isFinite(sample?.at) && sample.values && typeof sample.values === "object") return sample;
  } catch {
    // A missing or unreadable slot breaks the line at that point.
  }
}

export function updateTrends(source: string, card: string, time: number, readings: WidgetReading[]) {
  const points: Record<string, number[]> = {};
  if (!Number.isFinite(time)) return points;
  const scope = createHash("sha256")
    .update(JSON.stringify([source, card]))
    .digest("hex");
  const bucket = Math.floor(time / SAMPLE_INTERVAL);
  const key = (index: number) => scope + ":" + (index % SLOTS);
  const sample = { at: time, values: Object.fromEntries(readings.map((r) => [r.id, r.amount])) };
  const last = readSlot(key(bucket));
  if (!last || last.at < time) {
    try {
      history.set(key(bucket), JSON.stringify(sample));
    } catch {
      /* The current measurement can still render. */
    }
  }
  const slots = [sample];
  for (let i = bucket - 1; i > bucket - SLOTS; i--) {
    const older = readSlot(key(i));
    if (!older || Math.floor(older.at / SAMPLE_INTERVAL) !== i) break;
    slots.push(older);
  }
  for (const reading of readings) {
    const series: number[] = [];
    for (const slot of slots) {
      const value = slot.values[reading.id];
      if (typeof value !== "number" || !Number.isFinite(value)) break;
      series.push(value);
    }
    points[reading.id] = series.reverse();
  }
  return points;
}
