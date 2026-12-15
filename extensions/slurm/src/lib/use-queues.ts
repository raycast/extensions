import { useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { usePoll } from "./live";
import { fetchPerCluster, type ClusterResult } from "./multi";
import type { Job } from "./slurm";
import { fetchQueueSnapshot, type QueueSnapshot } from "./queue";

// Queue snapshots (queue.ts) for the clusters of a job list that have something
// pending: position, priority, dependencies and Slurm's estimated start. On a
// 30 s tick — priorities move on the scheduler's cadence — and failures are
// swallowed so the list never breaks on them.
export function useQueueSnapshots(results: ClusterResult<Job[]>[] | undefined): Record<string, QueueSnapshot> {
  const pendingHostsKey = useMemo(
    () =>
      JSON.stringify(
        (results ?? [])
          .filter((r) => r.ok && r.data.some((j) => j.state.toUpperCase().startsWith("PENDING")))
          .map((r) => r.host)
          .sort(),
      ),
    [results],
  );
  const { data, revalidate } = useCachedPromise(
    async (key: string) => {
      const res = await fetchPerCluster<QueueSnapshot>(JSON.parse(key) as string[], (h) => fetchQueueSnapshot(h));
      const out: Record<string, QueueSnapshot> = {};
      for (const r of res) if (r.ok) out[r.host] = r.data;
      return out;
    },
    [pendingHostsKey],
    { execute: pendingHostsKey !== "[]", keepPreviousData: true, onError: () => {} },
  );
  usePoll(revalidate, 30_000);
  return data ?? {};
}

export function estStartOf(queue: QueueSnapshot | undefined, jobId: string): string | null {
  return queue?.pending.find((p) => p.jobId === jobId)?.estStart ?? null;
}
