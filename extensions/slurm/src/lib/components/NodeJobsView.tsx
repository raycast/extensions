import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listNodeJobs, listNodes, type NodeJob, type SlurmNode } from "../slurm";
import { usePoll } from "../live";
import { fetchGpuDashboard } from "../gpu-dashboard";
import { fetchJobUsage, type JobUsage } from "../job-usage";
import { classifySshError } from "../errors";
import { ClusterAuthRow } from "./ClusterAuthRow";
import { JobDetailView } from "./JobDetailView";
import { fitSubtitleToRow, gpuCountFromTres, nodeStateColor, stateColor } from "../format";
import { jobRowAccessories, nodeAccessories } from "../row-ui";

// Who is on one node — pushed from the Node Utilization list. The node row you
// pressed Enter on is repeated at the top (same chips, same tint) so the numbers
// you drilled into stay on screen, and every job holding part of the node is
// listed below it with its owner. Enter on a job continues into the shared
// JobDetailView, the same way the All Jobs list does.
//
// Refreshed on the same 10 s tick as the job lists (the parent node list polls
// at 30 s — but here you're watching a single node, so match the job cadence).
export function NodeJobsView({ node, host, meUser }: { node: SlurmNode; host: string; meUser?: string }) {
  const {
    data,
    isLoading,
    error,
    revalidate: revalidateJobs,
  } = useCachedPromise((h: string, n: string) => listNodeJobs(h, n), [host, node.name], {
    keepPreviousData: true,
    // ClusterAuthRow is the error surface here (it carries the reauth action);
    // without this, useCachedPromise's default toast would also fire — once per
    // 10 s poll tick — for the same failure.
    onError: () => {},
  });

  // Live per-GPU telemetry for this cluster, when it serves a dashboard. This is
  // what turns "who holds this node" into "who is actually using it", and unlike
  // the srun streamer it covers every user's jobs. Resolves to null elsewhere,
  // in which case every row below renders exactly as it always has.
  const { data: dash, revalidate: revalidateDash } = useCachedPromise((h: string) => fetchGpuDashboard(h), [host], {
    keepPreviousData: true,
    onError: () => {},
  });

  // The node's own figures (top row) refresh too, not just its jobs; until the
  // first fetch lands, the row the user pressed Enter on stands in.
  const { data: nodes, revalidate: revalidateNode } = useCachedPromise((h: string) => listNodes(h), [host], {
    keepPreviousData: true,
    onError: () => {},
  });
  const liveNode = nodes?.find((n) => n.name === node.name) ?? node;

  usePoll(() => {
    revalidateJobs();
    revalidateDash();
  }, 10_000);
  usePoll(revalidateNode, 30_000);

  const jobs = useMemo(() => sortByFootprint(data ?? []), [data]);

  // Live GPU util / VRAM per job (job-usage.ts).
  const usageKey = useMemo(() => JSON.stringify(jobs.map((j) => [j.jobId, j.user, j.tres])), [jobs]);
  const { data: usage, revalidate: revalidateUsage } = useCachedPromise(
    (h: string, key: string, me: string) =>
      fetchJobUsage(
        h,
        (JSON.parse(key) as string[][]).map(([jobId, user, tres]) => ({ jobId, user, tres, state: "RUNNING" })),
        me,
      ),
    [host, usageKey, meUser ?? ""],
    { execute: jobs.length > 0, keepPreviousData: true, onError: () => {} },
  );
  usePoll(revalidateUsage, 20_000, jobs.length > 0);
  const userCount = useMemo(() => new Set(jobs.map((j) => j.user)).size, [jobs]);
  const nodeDash = dash?.byNode[node.name] ?? null;

  return (
    <List
      isLoading={isLoading && !data}
      navigationTitle={`${node.name} — ${host}`}
      searchBarPlaceholder="Filter jobs on this node…"
    >
      {error ? <ClusterAuthRow host={host} info={classifySshError(error, host)} onReauth={revalidateJobs} /> : null}

      <List.Section title="Node">
        <List.Item
          title={node.name}
          subtitle={liveNode.partitions.join(",")}
          icon={{ source: Icon.Circle, tintColor: nodeStateColor(liveNode.state) }}
          keywords={[host, liveNode.state, ...liveNode.partitions, liveNode.features]}
          accessories={nodeAccessories(liveNode, nodeDash)}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidateJobs()} />
              <ActionPanel.Section>
                <Action.CopyToClipboard title="Copy Node Name" content={node.name} />
                {liveNode.reason ? <Action.CopyToClipboard title="Copy Reason" content={liveNode.reason} /> : null}
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section
        title="Running Jobs"
        subtitle={jobs.length ? `${plural(jobs.length, "job")} · ${plural(userCount, "user")}` : undefined}
      >
        {jobs.length === 0 && !isLoading && !error ? (
          <List.Item title="No running jobs" icon={{ source: Icon.Moon, tintColor: Color.SecondaryText }} />
        ) : null}
        {jobs.map((job) => (
          <NodeJobRow key={job.jobId} job={job} host={host} meUser={meUser} usage={usage?.[job.jobId] ?? null} />
        ))}
      </List.Section>
    </List>
  );
}

// Biggest consumer first: this view exists to explain the node row's "gpu 6/8"
// and CPU chips, so the jobs accounting for most of them lead.
function sortByFootprint(jobs: NodeJob[]): NodeJob[] {
  return [...jobs].sort((a, b) => {
    const gpu = gpuCountFromTres(b.tres) - gpuCountFromTres(a.tres);
    if (gpu) return gpu;
    const cpu = (Number(b.cpus) || 0) - (Number(a.cpus) || 0);
    if (cpu) return cpu;
    return a.jobId.localeCompare(b.jobId);
  });
}

function NodeJobRow({
  job,
  host,
  meUser,
  usage,
}: {
  job: NodeJob;
  host: string;
  meUser?: string;
  usage: JobUsage | null;
}) {
  const { push } = useNavigation();
  const owned = !!meUser && job.user === meUser;
  const spansNodes = (Number(job.nodeCount) || 1) > 1;

  // The figures are the job's whole allocation, so flag the rows that aren't all
  // on this node rather than letting them read as this node's share.
  const extraTags: { value: string; tooltip: string }[] = [];
  if (spansNodes) extraTags.push({ value: `${job.nodeCount} nodes`, tooltip: "Allocation spans several nodes" });

  const { accessories, texts } = jobRowAccessories({
    state: "RUNNING",
    elapsed: job.elapsed,
    timeLimit: job.timeLimit,
    cpus: job.cpus,
    tres: job.tres,
    user: job.user,
    // Your own jobs carry the yellow the node list uses to mark "you have jobs
    // here", so that signal survives the drill-down; everyone else stays blue.
    userColor: owned ? Color.Yellow : Color.Blue,
    usage,
    extraTags,
  });
  const rowTexts = [job.jobId, ...texts];

  return (
    <List.Item
      title={job.jobId}
      // Same budgeting as the All Jobs rows: the name is the only element that
      // can overflow, so give it whatever width the chips leave behind.
      subtitle={fitSubtitleToRow(job.name, rowTexts)}
      keywords={[job.user, job.name, job.partition, job.jobId]}
      icon={{ source: Icon.Hammer, tintColor: stateColor("RUNNING") }}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action
            title="View Details"
            icon={Icon.Eye}
            onAction={() => push(<JobDetailView host={host} jobId={job.jobId} owned={owned} />)}
          />
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Job ID"
              content={job.jobId}
              shortcut={{ modifiers: ["cmd"], key: "." }}
            />
            <Action.CopyToClipboard title="Copy User" content={job.user} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}
