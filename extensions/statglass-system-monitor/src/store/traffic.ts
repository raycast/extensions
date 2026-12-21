// Each machine's daily traffic, written by the background check and read by the Dashboard's Network row.
import type { Snapshot } from "../core/snapshot";
import { type Traffic, type TrafficTotals, addTraffic, trafficTotals } from "../core/traffic";
import { readJson, writeJson } from "./files";

const FILE = "traffic.json";

export function countTraffic(id: string, s: Snapshot) {
  if (!s.netCounters?.length) return;
  const all = readJson<Record<string, Traffic>>(FILE) ?? {};
  all[id] = addTraffic(all[id], s.netCounters, s.receivedAt);
  writeJson(FILE, all);
}

/** Forgets machines that were removed. */
export function keepTraffic(ids: Set<string>) {
  const all = readJson<Record<string, Traffic>>(FILE);
  if (!all || Object.keys(all).every((id) => ids.has(id))) return;
  writeJson(FILE, Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id))));
}

export const trafficOf = (id: string, now: number): TrafficTotals | undefined =>
  trafficTotals(readJson<Record<string, Traffic>>(FILE)?.[id], now);
