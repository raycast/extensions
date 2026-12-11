import { useEffect, useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { cancelJob, type Job } from "../slurm";
import { matchesQuery } from "../search";
import { type ClusterResult } from "../multi";
import { showSshErrorToast } from "../errors";
import { fitSubtitleToRow, stateColor } from "../format";
import { jobHaystack } from "../jobs";
import { jobRowAccessories } from "../row-ui";
import { type JobUsage } from "../job-usage";
import { type QueueSnapshot, dependencyTargets, queueStanding, userStanding } from "../queue";
import { estStartOf } from "../use-queues";
import { type SitePolicy } from "../site";
import { hiddenJobsNote } from "../explain";
import { ClusterAuthRow } from "./ClusterAuthRow";
import { JobDetailView } from "./JobDetailView";
import { ClusterFilterDropdown, FILTER_ALL, applyClusterFilter, partitionsByCluster } from "./ClusterFilter";

// A cluster-wide queue can hold many thousands of jobs. Instantiating a
// heavyweight <List.Item> for every one at once exhausts the Raycast worker heap,
// so rows are rendered in bounded pages and Raycast loads more on scroll.
const PAGE_SIZE = 100;

type OkCluster = Extract<ClusterResult<Job[]>, { ok: true }>;

type JobListProps = {
  results: ClusterResult<Job[]>[] | undefined;
  /** Current Slurm user per cluster. */
  users: Record<string, string>;
  /** Live GPU util / VRAM per cluster and job (job-usage.ts). */
  usage: Record<string, Record<string, JobUsage>>;
  /** Queue snapshots for clusters with pending jobs (queue.ts). */
  queues: Record<string, QueueSnapshot | undefined>;
  /** Cluster settings, to explain data a cluster hides (site.ts). */
  policies?: Record<string, SitePolicy | null>;
  isLoading: boolean;
  revalidate: () => void;
  /** Changes when the dataset changes, to reset pagination. */
  resetKey: string;
  navigationTitle: string;
  emptyDescription: string;
  /**
   * "mine": your own jobs — queue chip on pending rows, fairshare in the section
   * header. "all": everyone's jobs — owner chip on every row.
   */
  mode: "mine" | "all";
};

export function JobList({
  results,
  users,
  usage,
  queues,
  policies = {},
  isLoading,
  revalidate,
  resetKey,
  navigationTitle,
  emptyDescription,
  mode,
}: JobListProps) {
  const [filter, setFilter] = useState<string>(FILTER_ALL);
  const [searchText, setSearchText] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const partitionsPerCluster = useMemo(
    () => partitionsByCluster<Job>(results ?? [], (job) => job.partition),
    [results],
  );

  const filtered = useMemo(
    () => applyClusterFilter<Job>(results ?? [], filter, (job) => job.partition),
    [results, filter],
  );

  // Reset to the first page whenever the dataset, filter, or search changes.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [resetKey, filter, searchText]);

  const allFailures = (results ?? []).filter((result) => !result.ok);
  const okClusters = filtered.filter((result): result is OkCluster => result.ok);
  const { matchesPerHost, shownByHost, totalJobs } = paginateJobs(okClusters, searchText, visibleCount);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search jobs across clusters…"
      navigationTitle={navigationTitle}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: visibleCount < totalJobs,
        onLoadMore: () => setVisibleCount((count) => count + PAGE_SIZE),
      }}
      searchBarAccessory={
        <ClusterFilterDropdown tooltip="Filter" value={filter} onChange={setFilter} clusters={partitionsPerCluster} />
      }
    >
      {allFailures.map((result) =>
        !result.ok ? (
          <ClusterAuthRow key={`err:${result.host}`} host={result.host} info={result.error} onReauth={revalidate} />
        ) : null,
      )}

      {totalJobs === 0 && allFailures.length === 0 && !isLoading ? (
        <List.EmptyView title="No jobs" description={emptyDescription} icon={Icon.Tray} />
      ) : null}

      {okClusters.map((result) => {
        const jobs = shownByHost.get(result.host);
        if (!jobs || jobs.length === 0) return null;
        const host = result.host;
        const queue = queues[host];
        const me = users[host];
        const subtitle = [
          `${matchesPerHost.get(host) ?? 0} jobs`,
          mode === "mine" ? fairshareSummary(queue, me ?? "") : (hiddenJobsNote(policies[host]) ?? ""),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <List.Section key={host} title={host} subtitle={subtitle}>
            {jobs.map((job) => (
              <JobItem
                key={`${host}:${job.jobId}`}
                job={job}
                host={host}
                mode={mode}
                owned={mode === "mine" || (!!job.user && !!me && job.user === me)}
                queue={queue}
                usage={usage[host]?.[job.jobId] ?? null}
                onCancelled={revalidate}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

// We filter the full in-memory dataset ourselves (List filtering disabled) so
// search spans every job, not just the currently-paginated rows. Flatten the
// matches in cluster order, then slice to the visible page and regroup into
// sections — this bounds how many List.Items exist in the tree at once.
function paginateJobs(clusters: OkCluster[], searchText: string, visibleCount: number) {
  const flat: { host: string; job: Job }[] = [];
  const matchesPerHost = new Map<string, number>();
  for (const cluster of clusters) {
    for (const job of cluster.data) {
      if (!matchesQuery(jobHaystack(cluster.host, job), searchText)) continue;
      flat.push({ host: cluster.host, job });
      matchesPerHost.set(cluster.host, (matchesPerHost.get(cluster.host) ?? 0) + 1);
    }
  }
  const shownByHost = new Map<string, Job[]>();
  for (const { host, job } of flat.slice(0, visibleCount)) {
    const jobs = shownByHost.get(host);
    if (jobs) jobs.push(job);
    else shownByHost.set(host, [job]);
  }
  return { matchesPerHost, shownByHost, totalJobs: flat.length };
}

// "fairshare 0.020 · 4/4" — your fairshare and its rank among the users who
// currently have competing pending jobs on this cluster.
function fairshareSummary(queue: QueueSnapshot | undefined, user: string): string {
  if (!queue || !user) return "";
  const s = userStanding(queue, user);
  // Only the rank: the raw 0–1 value would be a second fairshare metric next
  // to the priority points the job detail shows.
  if (s.fairshare == null || s.rank == null || s.rivals < 2) return "";
  return `fairshare rank ${s.rank}/${s.rivals}`;
}

// The queue chip on a pending row, replacing the reason chip: "#4/10" when it
// competes on priority, "after 61933" when it waits on a dependency. Priority
// goes to the tooltip; the estimated start is the row's time chip.
function queueTag(queue: QueueSnapshot | undefined, job: Job): { value: string; tooltip: string } | null {
  if (!queue || !job.state.toUpperCase().startsWith("PENDING")) return null;
  const st = queueStanding(queue, job.jobId);
  if (!st) return null;
  const deps = dependencyTargets(queue, st.job.dependency);
  if (deps.length) {
    return {
      value: `after ${deps.map((d) => d.jobId).join(", ")}`,
      tooltip: `Waiting for ${deps.map((d) => `${d.jobId} (${d.status})`).join(", ")}`,
    };
  }
  if (st.position == null) return null;
  const prio = st.job.priority != null ? st.job.priority.toLocaleString("en-US") : "?";
  return {
    value: `#${st.position}/${st.of}`,
    tooltip: `Position ${st.position} of ${st.of} in ${st.job.partition} · priority ${prio}`,
  };
}

function JobItem({
  job,
  host,
  mode,
  owned,
  queue,
  usage,
  onCancelled,
}: {
  job: Job;
  host: string;
  mode: "mine" | "all";
  owned: boolean;
  queue: QueueSnapshot | undefined;
  usage: JobUsage | null;
  onCancelled: () => void;
}) {
  const { push } = useNavigation();

  const { accessories, texts } = jobRowAccessories({
    ...job,
    // The owner chip only makes sense when the list mixes users. Your own jobs
    // carry yellow, matching the node drill-down's "you" colour.
    user: mode === "all" ? job.user : undefined,
    userColor: owned ? Color.Yellow : Color.Blue,
    reason: job.reasonOrNodeList,
    queueTag: mode === "mine" ? queueTag(queue, job) : null,
    estStart: estStartOf(queue, job.jobId),
    usage,
  });

  return (
    <List.Item
      title={job.jobId}
      // The job name is the only element Raycast lets overflow, so truncate it
      // against the row's character budget (title + accessories). This keeps the
      // accessories (e.g. the GPU chip) visible and shortens the name instead.
      subtitle={fitSubtitleToRow(job.name, [job.jobId, ...texts])}
      icon={{ source: Icon.Hammer, tintColor: stateColor(job.state) }}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action
            title="View Details"
            icon={Icon.Eye}
            onAction={() => push(<JobDetailView host={host} jobId={job.jobId} owned={owned} />)}
          />
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Job ID" content={job.jobId} shortcut={Keyboard.Shortcut.Common.Copy} />
            <Action
              title="Cancel Job"
              icon={Icon.Stop}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={async () => {
                const ok = await confirmAlert({
                  title: `Cancel job ${job.jobId} on ${host}?`,
                  message: job.name,
                  icon: Icon.Stop,
                  primaryAction: { title: "scancel", style: Alert.ActionStyle.Destructive },
                });
                if (!ok) return;
                try {
                  await cancelJob(host, job.jobId);
                  await showToast({ style: Toast.Style.Success, title: `Cancelled ${job.jobId}` });
                  onCancelled();
                } catch (err) {
                  await showSshErrorToast(err, host, `Cancel ${job.jobId}`);
                }
              }}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
