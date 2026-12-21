import { Cache } from "@raycast/api";
import type { GrowthModel } from "./growth-parts";

// Show Disk Growth's last answer (DZG-965): the next opening draws it at once, then reads Mint's records again. At
// most 4 buckets × 40 parts × 30 days, about 50 KB on Yukun's Mac (2026-11-23).
const cache = new Cache({ namespace: "mint-growth", capacity: 2 * 1024 * 1024 });
const KEY = "by-bucket-v1";

export function readKeptGrowth(): GrowthModel | undefined {
  try {
    const kept = JSON.parse(cache.get(KEY) ?? "null") as GrowthModel | null;
    return kept && Array.isArray(kept.buckets) && typeof kept.newestAt === "number" ? kept : undefined;
  } catch {
    return undefined;
  }
}

export function keepGrowth(model: GrowthModel): void {
  try {
    cache.set(KEY, JSON.stringify(model));
  } catch {
    // A full cache only costs the next opening its first frame.
  }
}
