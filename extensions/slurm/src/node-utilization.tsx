import { useEffect, useMemo, useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, List, environment, useNavigation, Keyboard } from "@raycast/api";
import { usePoll } from "./lib/live";
import { useCachedPromise } from "@raycast/utils";
import { listJobs, listNodes, type Job, type SlurmNode } from "./lib/slurm";
import { fetchGpuDashboard, type DashboardNode, type GpuDashboard } from "./lib/gpu-dashboard";
import { formatMem, nodeStateColor } from "./lib/format";
import { allocatedVramPct, gpuAccessories, nodeAccessories } from "./lib/row-ui";
import { classifySshError } from "./lib/errors";
import { STATE_TONE, aggregateFigures, nodeFigures, nodesChart, stateCounts } from "./lib/node-chart";
import { expandHostlist } from "./lib/hostlist";
import { useActiveHosts, useSlurmUsers } from "./lib/session";
import { fetchPerCluster, type ClusterResult } from "./lib/multi";
import { matchesQuery } from "./lib/search";
import { ClusterAuthRow } from "./lib/components/ClusterAuthRow";
import { NodeJobsView } from "./lib/components/NodeJobsView";
import {
  ClusterFilterDropdown,
  FILTER_ALL,
  applyClusterFilter,
  partitionsByCluster,
} from "./lib/components/ClusterFilter";
import { NoHostView } from "./lib/components/NoHostView";

// A large cluster can expose thousands of nodes. Render in bounded pages so the
// List.Item tree can't exhaust the Raycast worker heap.
const PAGE_SIZE = 100;

export default function NodeUtilization() {
  const { hosts, isLoading: hostsLoading } = useActiveHosts();
  const { users } = useSlurmUsers(hosts);
  const [filter, setFilter] = useState<string>(FILTER_ALL);
  const [searchText, setSearchText] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const hostsKey = useMemo(() => JSON.stringify(hosts), [hosts]);
  const usersKey = useMemo(() => JSON.stringify(hosts.map((h) => [h, users[h] ?? ""])), [hosts, users]);

  const {
    data: nodeResults,
    isLoading: nodesLoading,
    revalidate: revalidateNodes,
  } = useCachedPromise(
    async (key: string) => {
      const list = (JSON.parse(key) as string[]).filter(Boolean);
      return fetchPerCluster<SlurmNode[]>(list, (h) => listNodes(h));
    },
    [hostsKey],
    { execute: hosts.length > 0, keepPreviousData: true },
  );

  const { data: jobResults, revalidate: revalidateMine } = useCachedPromise(
    async (key: string) => {
      const pairs = JSON.parse(key) as Array<[string, string]>;
      const list = pairs.map(([h]) => h).filter((h) => h && !!users[h]);
      return fetchPerCluster<Job[]>(list, (h) => listJobs(h, users[h] ?? ""));
    },
    [usersKey],
    {
      execute: hosts.length > 0 && hosts.some((h) => !!users[h]),
      keepPreviousData: true,
      onError: () => {},
    },
  );

  // Live GPU telemetry, for the clusters that serve a dashboard. Kept in its own
  // request rather than folded into listNodes so a slow or missing dashboard
  // never delays the node list itself — fetchGpuDashboard resolves to null
  // instead of throwing, so there is no per-cluster error row to render here.
  const { data: dashboards, revalidate: revalidateDash } = useCachedPromise(
    async (key: string) => {
      const list = (JSON.parse(key) as string[]).filter(Boolean);
      const pairs = await Promise.all(list.map(async (h) => [h, await fetchGpuDashboard(h)] as const));
      return Object.fromEntries(pairs) as Record<string, GpuDashboard | null>;
    },
    [hostsKey],
    { execute: hosts.length > 0, keepPreviousData: true, onError: () => {} },
  );

  usePoll(
    () => {
      revalidateNodes();
      revalidateDash();
      revalidateMine();
    },
    30_000,
    hosts.length > 0,
  );

  // Per-cluster set of nodes the user has running jobs on.
  const myNodeSets = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    for (const r of jobResults ?? []) {
      if (!r.ok) continue;
      map[r.host] = buildNodeSet(r.data);
    }
    return map;
  }, [jobResults]);

  const partitionsPerCluster = useMemo(
    () => partitionsByCluster<SlurmNode>((nodeResults ?? []) as ClusterResult<SlurmNode[]>[], (n) => n.partitions),
    [nodeResults],
  );

  const filtered = useMemo(
    () =>
      applyClusterFilter<SlurmNode>(
        (nodeResults ?? []) as ClusterResult<SlurmNode[]>[],
        filter,
        (n) => n.partitions,
        (host, n) => myNodeSets[host]?.has(n.name) ?? false,
      ),
    [nodeResults, filter, myNodeSets],
  );

  // Reset to the first page whenever the dataset, filter, or search changes.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [hostsKey, filter, searchText]);

  if (!hostsLoading && hosts.length === 0) return <NoHostView />;

  const allFailures = (nodeResults ?? []).filter((r) => !r.ok);
  const okClusters = filtered.filter((r): r is Extract<ClusterResult<SlurmNode[]>, { ok: true }> => r.ok);

  // We filter the full in-memory dataset ourselves (List filtering disabled) so
  // search spans every node, not just the currently-paginated rows. Flatten the
  // matches in cluster order, then slice to the visible page and regroup into
  // sections — this bounds how many List.Items exist in the tree at once.
  const flat: { host: string; node: SlurmNode }[] = [];
  const matchesPerHost = new Map<string, number>();
  for (const r of okClusters) {
    for (const node of r.data) {
      if (!matchesQuery(nodeHaystack(r.host, node), searchText)) continue;
      flat.push({ host: r.host, node });
      matchesPerHost.set(r.host, (matchesPerHost.get(r.host) ?? 0) + 1);
    }
  }
  const totalNodes = flat.length;
  const shownByHost = new Map<string, SlurmNode[]>();
  for (const { host, node } of flat.slice(0, visibleCount)) {
    const arr = shownByHost.get(host);
    if (arr) arr.push(node);
    else shownByHost.set(host, [node]);
  }

  return (
    <List
      isLoading={hostsLoading || (nodesLoading && !nodeResults)}
      filtering={false}
      onSearchTextChange={setSearchText}
      navigationTitle="HPC Util"
      searchBarPlaceholder="Filter nodes…"
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: visibleCount < totalNodes,
        onLoadMore: () => setVisibleCount((c) => c + PAGE_SIZE),
      }}
      searchBarAccessory={
        <ClusterFilterDropdown
          tooltip="Filter"
          value={filter}
          onChange={setFilter}
          clusters={partitionsPerCluster}
          includeMine
        />
      }
    >
      {allFailures.map((r) =>
        !r.ok ? <ClusterAuthRow key={`err:${r.host}`} host={r.host} info={r.error} onReauth={revalidateNodes} /> : null,
      )}

      {totalNodes === 0 && allFailures.length === 0 && !nodesLoading ? (
        <List.EmptyView
          title={searchText || filter !== FILTER_ALL ? "No nodes match this filter" : "No nodes"}
          description={searchText || filter !== FILTER_ALL ? "Clear the search or pick another partition." : undefined}
          icon={Icon.MagnifyingGlass}
        />
      ) : null}

      {okClusters.map((r) => {
        const nodes = shownByHost.get(r.host);
        if (!nodes || nodes.length === 0) return null;
        const scoped = filter !== FILTER_ALL;
        return (
          <List.Section key={r.host} title={r.host} subtitle={`${matchesPerHost.get(r.host) ?? 0} nodes`}>
            {searchText ? null : (
              <OverviewRow
                host={r.host}
                nodes={r.data}
                dash={dashboards?.[r.host] ?? null}
                names={scoped ? r.data.map((n) => n.name) : null}
                meUser={users[r.host]}
              />
            )}
            {nodes.map((n) => (
              <NodeRow
                key={`${r.host}:${n.name}`}
                n={n}
                host={r.host}
                meUser={users[r.host]}
                myJobs={myNodeSets[r.host]?.has(n.name) ?? false}
                dash={dashboards?.[r.host]?.byNode[n.name] ?? null}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function NodeRow({
  n,
  host,
  meUser,
  myJobs,
  dash,
}: {
  n: SlurmNode;
  host: string;
  meUser?: string;
  myJobs: boolean;
  dash: DashboardNode | null;
}) {
  const { push } = useNavigation();

  const accessories: List.Item.Accessory[] = nodeAccessories(n, dash);
  if (myJobs) {
    accessories.push({ icon: { source: Icon.Person, tintColor: Color.Yellow }, tooltip: "Your jobs run here" });
  }

  return (
    <List.Item
      title={{ value: n.name, tooltip: [n.state, n.partitions.join(","), n.reason].filter(Boolean).join(" · ") }}
      icon={{ source: Icon.Circle, tintColor: nodeStateColor(n.state) }}
      keywords={[host, n.state, ...n.partitions, n.features]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action
            title="Show Running Jobs"
            icon={Icon.Hammer}
            onAction={() => push(<NodeJobsView node={n} host={host} meUser={meUser} />)}
          />
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Node Name" content={n.name} />
            {n.reason ? <Action.CopyToClipboard title="Copy Reason" content={n.reason} /> : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

// First row of each cluster section: the whole cluster (or the partition the
// dropdown narrows to) summarised with the same chips a node row uses; ↵ opens
// the one-screen chart of every node.
function OverviewRow({
  host,
  nodes,
  dash,
  names,
  meUser,
}: {
  host: string;
  nodes: SlurmNode[];
  dash: GpuDashboard | null;
  names: string[] | null;
  meUser?: string;
}) {
  const { push } = useNavigation();
  const total = aggregateFigures(
    nodes.map((n) => nodeFigures(n, "load", dash?.byNode[n.name])),
    nodes,
    "load",
  );
  return (
    <List.Item
      title="Overview"
      icon={{ source: Icon.BarChart, tintColor: Color.Blue }}
      keywords={[host]}
      accessories={gpuAccessories({
        gpuTotal: total.gpuTotal,
        gpuAlloc: total.gpuAlloc,
        gpuUtil: total.gpuUtil,
        vram: dash ? allocatedVramPct(nodes.flatMap((n) => dash.byNode[n.name]?.gpus ?? [])) : null,
      })}
      actions={
        <ActionPanel>
          <Action
            title="Show Overview"
            icon={Icon.BarChart}
            onAction={() => push(<ClusterOverview host={host} names={names} meUser={meUser} />)}
          />
        </ActionPanel>
      }
    />
  );
}

// The whole cluster on one screen: per-node bars (or per-shape rows plus a
// state strip when there are too many nodes), with totals in the sidebar.
// Fetches on its own so it stays live while open; the node drill-down stays
// reachable from the action panel.
function ClusterOverview({ host, names, meUser }: { host: string; names: string[] | null; meUser?: string }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (h: string) => {
      const [nodes, dash] = await Promise.all([listNodes(h), fetchGpuDashboard(h)]);
      return { nodes, dash };
    },
    [host],
    // Errors render in the body on first load; after that a failed tick just
    // keeps the last good picture.
    { keepPreviousData: true, onError: () => {} },
  );
  usePoll(revalidate, 30_000);

  const keep = names ? new Set(names) : null;
  const nodes = (data?.nodes ?? []).filter((n) => !keep || keep.has(n.name));
  const dash = data?.dash?.byNode ?? null;
  const total = nodes.length
    ? aggregateFigures(
        nodes.map((n) => nodeFigures(n, "load", dash?.[n.name])),
        nodes,
        "load",
      )
    : null;

  let markdown = "";
  if (error && !data) {
    const info = classifySshError(error, host);
    markdown = `### ${info.title}\n\n${info.hint ?? info.message}`;
  } else if (data) {
    markdown = [
      nodes.length
        ? nodesChart({
            nodes,
            mode: "load",
            appearance: environment.appearance,
            dash,
            totalLabel: "all",
            title: "Nodes",
          })
        : "No nodes.",
    ].join("\n\n");
  }

  const realMB = nodes.reduce((a, n) => a + n.realMemoryMB, 0);
  const usedMB = nodes.reduce((a, n) => a + Math.max(0, n.realMemoryMB - n.freeMemoryMB), 0);
  const cores = nodes.reduce((a, n) => a + n.cpuTot, 0);
  const coresAlloc = nodes.reduce((a, n) => a + n.cpuAlloc, 0);

  return (
    <Detail
      isLoading={isLoading && !data}
      navigationTitle={`${host}${names ? " (filtered)" : ""} — Overview`}
      markdown={markdown}
      metadata={
        total ? (
          <Detail.Metadata>
            <Detail.Metadata.TagList title={`Nodes · ${nodes.length}`}>
              {stateCounts(nodes).map((c) => (
                <Detail.Metadata.TagList.Item key={c.kind} text={`${c.count} ${c.kind}`} color={STATE_TONE[c.kind]} />
              ))}
            </Detail.Metadata.TagList>
            {/* Absolute amounts only — the chart's "all" row has the percentages. */}
            <Detail.Metadata.Label title="Cores Allocated" text={`${coresAlloc} / ${cores}`} icon={Icon.ComputerChip} />
            <Detail.Metadata.Label
              title="Memory"
              text={`${formatMem(usedMB)} / ${formatMem(realMB)}`}
              icon={Icon.MemoryStick}
            />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => revalidate()}
          />
          {nodes.length ? (
            <ActionPanel.Submenu title="Show Running Jobs on…" icon={Icon.Hammer}>
              {nodes.map((n) => (
                <Action.Push
                  key={n.name}
                  title={n.name}
                  icon={{ source: Icon.Circle, tintColor: nodeStateColor(n.state) }}
                  target={<NodeJobsView node={n} host={host} meUser={meUser} />}
                />
              ))}
            </ActionPanel.Submenu>
          ) : null}
        </ActionPanel>
      }
    />
  );
}

// Fields the search bar matches against — mirrors the old List.Item `keywords`
// plus the node name (Raycast's built-in search used to cover the title).
function nodeHaystack(host: string, n: SlurmNode): string {
  return [host, n.name, n.state, ...n.partitions, n.features].join(" ");
}

function buildNodeSet(jobs: Job[]): Set<string> {
  const set = new Set<string>();
  for (const j of jobs) {
    if (j.state !== "RUNNING") continue;
    for (const n of expandHostlist(j.reasonOrNodeList)) set.add(n);
  }
  return set;
}
