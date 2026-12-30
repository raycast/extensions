import { useMemo, useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import { usePoll } from "./live";
import type { ClusterResult } from "./multi";
import type { Job } from "./slurm";
import { fetchJobUsage, type JobUsage, type UsageJob } from "./job-usage";

// Live GPU usage for the running jobs of a per-cluster job list (My Jobs, All Jobs).
//
// Re-fetched when the set of running jobs changes and on its own 20 s tick —
// not on every 10 s list refresh: sstat and the dashboard sample on 30 s-ish
// cadences anyway, and each refresh costs an SSH round trip per cluster.
// Failures are swallowed: usage is decoration, the list must never break on it.
export function useJobsUsage(
  results: ClusterResult<Job[]>[] | undefined,
  users: Record<string, string>,
): Record<string, Record<string, JobUsage>> {
  const latest = useRef(results);
  latest.current = results;

  // Identity of what's running, per cluster: only this restarts the fetch.
  const runningKey = useMemo(
    () =>
      JSON.stringify(
        (results ?? []).map((r) => [
          r.host,
          r.ok ? r.data.filter((j) => j.state === "RUNNING").map((j) => j.jobId) : [],
        ]),
      ),
    [results],
  );

  const { data, revalidate } = useCachedPromise(
    async (key: string, usersJson: string) => {
      const hosts = (JSON.parse(key) as [string, string[]][]).filter(([, ids]) => ids.length).map(([h]) => h);
      const me = JSON.parse(usersJson) as Record<string, string>;
      const out: Record<string, Record<string, JobUsage>> = {};
      await Promise.all(
        hosts.map(async (h) => {
          const r = latest.current?.find((x) => x.host === h);
          if (!r || !r.ok) return;
          const jobs: UsageJob[] = r.data.map((j) => ({ jobId: j.jobId, state: j.state, tres: j.tres, user: j.user }));
          try {
            out[h] = await fetchJobUsage(h, jobs, me[h] ?? "");
          } catch {
            /* usage is optional */
          }
        }),
      );
      return out;
    },
    [runningKey, JSON.stringify(users)],
    { execute: runningKey !== "[]", keepPreviousData: true, onError: () => {} },
  );

  usePoll(revalidate, 20_000);

  return data ?? {};
}
