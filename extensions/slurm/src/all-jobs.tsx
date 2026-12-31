import { useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { listAllJobs, type Job } from "./lib/slurm";
import { useActiveHosts, useSlurmUsers } from "./lib/session";
import { fetchPerCluster } from "./lib/multi";
import { usePoll } from "./lib/live";
import { useJobsUsage } from "./lib/use-job-usage";
import { useQueueSnapshots } from "./lib/use-queues";
import { useSitePolicies } from "./lib/site";
import { JobList } from "./lib/components/JobList";
import { NoHostView } from "./lib/components/NoHostView";

export default function AllJobs() {
  const { hosts, isLoading: hostsLoading } = useActiveHosts();
  // Current user per cluster — marks your own jobs and decides which jobs we can
  // read usage for via sstat (it only answers for your own steps).
  const { users } = useSlurmUsers(hosts);

  const hostsKey = useMemo(() => JSON.stringify(hosts), [hosts]);

  const {
    data: results,
    isLoading: jobsLoading,
    revalidate,
  } = useCachedPromise(
    async (key: string) => {
      const list = (JSON.parse(key) as string[]).filter(Boolean);
      return fetchPerCluster<Job[]>(list, (h) => listAllJobs(h));
    },
    [hostsKey],
    { execute: hosts.length > 0, keepPreviousData: true },
  );

  usePoll(revalidate, 10_000, hosts.length > 0);

  const usage = useJobsUsage(results, users);
  const queues = useQueueSnapshots(results);
  const policies = useSitePolicies(hosts);

  if (!hostsLoading && hosts.length === 0) return <NoHostView />;

  return (
    <JobList
      mode="all"
      results={results}
      users={users}
      usage={usage}
      queues={queues}
      policies={policies}
      // Spinner only for the first load; background ticks update silently.
      isLoading={hostsLoading || (jobsLoading && !results)}
      revalidate={revalidate}
      resetKey={hostsKey}
      navigationTitle={hosts.length ? `All Jobs — ${hosts.join(", ")}` : "All Slurm Jobs"}
      emptyDescription="No jobs in any active cluster's queue."
    />
  );
}
