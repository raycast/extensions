import { environment, LocalStorage } from "@raycast/api";
import { withNotificationLock } from "./lib/lock.ts";
import {
  readStatistics,
  recordRun,
  type Statistics,
} from "./lib/statistics.ts";
import type { ClearedApp, ClearReport } from "./lib/engine.ts";

const KEY = "notification-statistics-v1";

/**
 * Read validated extension-local aggregates. Do not replace damaged data on read
 * failure.
 */
export async function loadStatistics(): Promise<Statistics> {
  return readStatistics(await LocalStorage.getItem<string>(KEY));
}

/**
 * Append one run while the caller holds the mutation lock. A failed write does not
 * invalidate a completed store clear.
 */
export async function recordStatistics(
  apps: ClearedApp[],
  report: ClearReport,
  started: number,
  incomplete: boolean,
): Promise<void> {
  const prior = await loadStatistics();
  const stats = recordRun(
    prior,
    apps,
    report,
    performance.now() - started,
    incomplete,
  );
  await LocalStorage.setItem(KEY, JSON.stringify(stats));
}

/**
 * Serialize a confirmed reset with in-flight clears so counts cannot reappear from a
 * stale update.
 */
export async function resetStatistics(): Promise<void> {
  await withNotificationLock(environment.supportPath, () =>
    LocalStorage.removeItem(KEY),
  );
}
