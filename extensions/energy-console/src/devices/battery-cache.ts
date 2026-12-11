import { Cache } from "@raycast/api";
import { createHash } from "node:crypto";
import type { EcoFlowCredentials } from "../api/types";
import type { BatteryOverview } from "./battery-overview";

const cache = new Cache({ namespace: "battery-overview-v2" });

export function batteryScope({ accessKey, secretKey }: EcoFlowCredentials) {
  return createHash("sha256")
    .update(JSON.stringify([accessKey, secretKey]))
    .digest("hex");
}

export function readBatteryCache(scope: string): BatteryOverview | undefined {
  try {
    const raw = cache.get(scope);
    if (!raw) return;
    const result = JSON.parse(raw) as BatteryOverview;
    if (Array.isArray(result.gauges) && Number.isFinite(result.checkedAt)) return result;
  } catch {
    /* Refresh an unreadable cache entry. */
  }
}

export function saveBatteryCache(scope: string, value: BatteryOverview) {
  if (value.online > 0 && value.failed === value.online) {
    const previous = readBatteryCache(scope);
    return previous?.gauges.length ? { overview: previous, stale: true } : { overview: value, stale: true };
  }
  try {
    cache.set(scope, JSON.stringify(value));
  } catch {
    // A cache write failure must still let the dashboard and widget show the current device readings.
  }
  return { overview: value, stale: false };
}

export function forgetBatteryCache(scope: string) {
  cache.remove(scope);
}
