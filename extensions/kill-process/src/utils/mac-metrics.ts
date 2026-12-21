import { getMacProcessMetrics as getNativeMacProcessMetrics } from "swift:../../swift";
import { isMac } from "./platform";

export type MacProcessMetric = {
  pid: number;
  memKiB?: number;
  responsiblePid?: number;
};

export async function fetchMacProcessMetrics(pids: number[]): Promise<Map<number, MacProcessMetric>> {
  const byPid = new Map<number, MacProcessMetric>();
  if (!isMac || pids.length === 0) {
    return byPid;
  }

  try {
    const metrics = (await getNativeMacProcessMetrics(pids)) as unknown[];
    for (const raw of metrics) {
      if (!raw || typeof raw !== "object") {
        continue;
      }
      const entry = raw as Partial<MacProcessMetric>;
      if (typeof entry.pid !== "number" || !Number.isInteger(entry.pid)) {
        continue;
      }
      byPid.set(entry.pid, {
        pid: entry.pid,
        memKiB: typeof entry.memKiB === "number" ? entry.memKiB : undefined,
        responsiblePid: typeof entry.responsiblePid === "number" ? entry.responsiblePid : undefined,
      });
    }
  } catch {
    // Fall back to `ps` rss and bundle-path grouping if the native helper fails.
  }

  return byPid;
}
