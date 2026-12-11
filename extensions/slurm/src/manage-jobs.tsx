import { useEffect, useMemo } from "react";
import { updateCommandMetadata } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listJobs, type Job } from "./lib/slurm";
import { useActiveHosts, useSlurmUsers } from "./lib/session";
import { fetchPerCluster } from "./lib/multi";
import { usePoll } from "./lib/live";
import { countByState, formatCounts } from "./lib/jobs";
import { useJobsUsage } from "./lib/use-job-usage";
import { useQueueSnapshots } from "./lib/use-queues";
import { JobList } from "./lib/components/JobList";
import { NoHostView } from "./lib/components/NoHostView";

export default function ManageJobs() {
  const { hosts, isLoading: hostsLoading } = useActiveHosts();
  const { users, isLoading: usersLoading } = useSlurmUsers(hosts);

  const usersKey = useMemo(() => JSON.stringify(hosts.map((h) => [h, users[h] ?? ""])), [hosts, users]);
  const ready = hosts.length > 0 && hosts.every((h) => !!users[h]);

  const {
    data: results,
    isLoading: jobsLoading,
    revalidate,
  } = useCachedPromise(
    async (key: string) => {
      const pairs = JSON.parse(key) as Array<[string, string]>;
      return fetchPerCluster<Job[]>(pairs.map(([h]) => h).filter(Boolean), (h) => listJobs(h, users[h] ?? ""));
    },
    [usersKey],
    { execute: ready, keepPreviousData: true },
  );

  usePoll(revalidate, 10_000, ready);

  // Live GPU util / VRAM for running jobs (job-usage.ts).
  const usage = useJobsUsage(results, users);
  // Queue standing (position, est. start, fairshare) for clusters where you have
  // something pending; failures never hide the job list.
  const queues = useQueueSnapshots(results);

  // Aggregate command subtitle — derived in render so we can key the side
  // effect on the *string*, not on the upstream object refs which churn
  // every revalidation tick even when the displayed value is unchanged.
  const subtitle = useMemo(() => {
    if (!hosts.length) return "";
    const all = (results ?? []).flatMap((r) => (r.ok ? r.data : []));
    return `${hosts.join(",")} — ${formatCounts(countByState(all))}`;
  }, [hosts, results]);

  useEffect(() => {
    void updateCommandMetadata({ subtitle });
  }, [subtitle]);

  if (!hostsLoading && hosts.length === 0) return <NoHostView />;

  return (
    <JobList
      mode="mine"
      results={results}
      users={users}
      usage={usage}
      queues={queues}
      // Spinner only for the first load; background ticks update silently.
      isLoading={hostsLoading || usersLoading || (jobsLoading && !results)}
      revalidate={revalidate}
      resetKey={usersKey}
      navigationTitle="My Jobs"
      emptyDescription="No queued or running jobs on any active cluster."
    />
  );
}
