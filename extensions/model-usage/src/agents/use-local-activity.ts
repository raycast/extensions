import { Cache, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";

import { activityRows } from "./activity.ts";
import { localActivity } from "./local-activity.ts";
import type { UsageCardRow } from "./usage-card.ts";

const index = new Cache({ namespace: "local-token-counts-v1" });

interface Source {
  accountId: string;
  activityDir?: string;
  lastFetchedAt?: number;
  usage: unknown;
  insights?: UsageCardRow[];
}

/** Scan only homes with a signed-in account. Keep log work off the quota fetch path. */
export function useLocalActivity(provider: "claude" | "codex", accounts: Source[]): Record<string, UsageCardRow[]> {
  const enabled = getPreferenceValues<Preferences>().localTokenAnalytics;
  const jobs = enabled
    ? accounts.flatMap((a) =>
        a.activityDir && a.usage
          ? [
              {
                id: a.accountId,
                dir: a.activityDir,
                at: a.lastFetchedAt,
                hasTrend: !!a.insights?.some((row) => row.series),
              },
            ]
          : [],
      )
    : [];
  const key = JSON.stringify(jobs);
  const [data, setData] = useState<{ key: string; rows: Record<string, UsageCardRow[]> }>();
  useEffect(() => {
    if (key === "[]") return;
    const controller = new AbortController();
    const scan = async () => {
      const rows: Record<string, UsageCardRow[]> = {};
      for (const job of JSON.parse(key) as typeof jobs) {
        if (controller.signal.aborted) return;
        const now = Date.now();
        const events = await localActivity(job.dir, provider, index, now, controller.signal);
        rows[job.id] = activityRows(events, now, { local: true, skipTrend: job.hasTrend });
      }
      if (!controller.signal.aborted) setData({ key, rows });
    };
    void scan().catch(() => {
      /* The live quotas remain usable if a log scan fails. */
    });
    return () => controller.abort();
  }, [provider, key]);
  if (!data || key === "[]") return {};
  if (data.key === key) return data.rows;
  // A refresh changes the key and starts a rescan; keep showing the last rows for the same
  // accounts meanwhile, so the local sections don't vanish and reappear on every refresh.
  const current = new Set(jobs.map((job) => job.id));
  return Object.fromEntries(Object.entries(data.rows).filter(([id]) => current.has(id)));
}
