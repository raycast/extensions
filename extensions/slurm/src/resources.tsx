import { useMemo, useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, List, environment, useNavigation, Keyboard } from "@raycast/api";
import { usePoll } from "./lib/live";
import { useCachedPromise } from "@raycast/utils";
import { listNodes, type SlurmNode } from "./lib/slurm";
import { formatGpuShape, formatMem, gpuCountFromGres, gpuModelFromGres } from "./lib/format";
import { useActiveHosts } from "./lib/session";
import { compressHostlist } from "./lib/hostlist";
import { STATE_TONE, nodesChart, stateCounts, stateKind } from "./lib/node-chart";
import { fetchPerCluster, type ClusterResult } from "./lib/multi";
import { ClusterAuthRow } from "./lib/components/ClusterAuthRow";
import {
  ClusterFilterDropdown,
  FILTER_ALL,
  applyClusterFilter,
  partitionsByCluster,
} from "./lib/components/ClusterFilter";
import { NoHostView } from "./lib/components/NoHostView";

type Group = {
  key: string;
  partitions: string;
  cpuTot: number;
  memMB: number;
  gres: string;
  gpuModel: string;
  gpuCount: number;
  features: string;
  nodes: SlurmNode[];
};

export default function Resources() {
  const { hosts, isLoading: hostsLoading } = useActiveHosts();
  const [filter, setFilter] = useState<string>(FILTER_ALL);

  const hostsKey = useMemo(() => JSON.stringify(hosts), [hosts]);

  const {
    data: results,
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (key: string) => {
      const list = (JSON.parse(key) as string[]).filter(Boolean);
      return fetchPerCluster<SlurmNode[]>(list, (h) => listNodes(h));
    },
    [hostsKey],
    { execute: hosts.length > 0, keepPreviousData: true },
  );

  usePoll(revalidate, 30_000, hosts.length > 0);

  const partitionsPerCluster = useMemo(
    () => partitionsByCluster<SlurmNode>((results ?? []) as ClusterResult<SlurmNode[]>[], (n) => n.partitions),
    [results],
  );

  const filtered = useMemo(
    () => applyClusterFilter<SlurmNode>((results ?? []) as ClusterResult<SlurmNode[]>[], filter, (n) => n.partitions),
    [results, filter],
  );

  if (!hostsLoading && hosts.length === 0) return <NoHostView />;

  const allFailures = (results ?? []).filter((r) => !r.ok);
  const filteredSuccesses = filtered.filter((r) => r.ok);

  return (
    <List
      isLoading={hostsLoading || (isLoading && !results)}
      navigationTitle="HPC Info"
      searchBarPlaceholder="Filter shapes…"
      searchBarAccessory={
        <ClusterFilterDropdown tooltip="Filter" value={filter} onChange={setFilter} clusters={partitionsPerCluster} />
      }
    >
      {allFailures.map((r) =>
        !r.ok ? <ClusterAuthRow key={`err:${r.host}`} host={r.host} info={r.error} onReauth={revalidate} /> : null,
      )}

      {!isLoading && allFailures.length === 0 && filteredSuccesses.every((r) => !r.ok || r.data.length === 0) ? (
        <List.EmptyView title="No nodes" description="Nothing reported for this selection." icon={Icon.HardDrive} />
      ) : null}

      {filteredSuccesses.map((r) => {
        if (!r.ok) return null;
        const groups = groupNodes(r.data);
        return (
          <List.Section key={r.host} title={r.host} subtitle={`${r.data.length} nodes`}>
            {groups.map((g) => (
              <GroupItem key={`${r.host}:${g.key}`} g={g} host={r.host} />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function shapeTitle(g: Group): string {
  const base = `${g.cpuTot} CPU · ${formatMem(g.memMB)}`;
  return g.gpuCount > 0 ? `${formatGpuShape(g.gpuCount, g.gpuModel)} · ${base}` : base;
}

function GroupItem({ g, host }: { g: Group; host: string }) {
  const { push } = useNavigation();
  const title = shapeTitle(g);
  const idle = g.nodes.filter((n) => stateKind(n.state) === "idle").length;
  const accessories: List.Item.Accessory[] = [];
  if (idle) accessories.push({ tag: { value: `${idle} idle`, color: Color.Green }, tooltip: "Idle nodes" });
  accessories.push({
    text: `×${g.nodes.length}`,
    tooltip: `${g.nodes.length} ${g.nodes.length === 1 ? "node" : "nodes"}`,
  });

  return (
    <List.Item
      title={title}
      subtitle={g.partitions || "—"}
      keywords={[host, g.partitions, g.gres, g.features, g.gpuModel]}
      icon={{ source: g.gpuCount > 0 ? Icon.ComputerChip : Icon.HardDrive, tintColor: Color.Blue }}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action title="View Details" icon={Icon.Eye} onAction={() => push(<GroupDetail initial={g} host={host} />)} />
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Hostlist"
              content={compressHostlist(g.nodes.map((n) => n.name))}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard title="Copy Node Names" content={g.nodes.map((n) => n.name).join(",")} />
            <Action.CopyToClipboard title="Copy Shape Description" content={title} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

// One screen: heading, a per-node occupancy chart (what the scheduler has
// handed out on each node of this shape), and the static facts in the sidebar.
// Refetches on its own so the occupancy stays live while it is open.
function GroupDetail({ initial, host }: { initial: Group; host: string }) {
  // Starts from the list's data (`initial`), so failed ticks stay silent.
  const { data, isLoading, revalidate } = useCachedPromise((h: string) => listNodes(h), [host], {
    keepPreviousData: true,
    onError: () => {},
  });
  usePoll(revalidate, 30_000);

  const g = (data && groupNodes(data).find((x) => x.key === initial.key)) || initial;
  const title = shapeTitle(g);
  const hostlist = compressHostlist(g.nodes.map((n) => n.name));
  const markdown = [
    `### ${title}`, // the shape is the heading; nowhere else on this screen
    nodesChart({
      nodes: g.nodes,
      mode: "alloc",
      appearance: environment.appearance,
      totalLabel: g.nodes.length > 1 ? "all" : undefined,
      budget: 320,
      title: "Occupancy",
    }),
  ].join("\n\n");
  const features = g.features.split(",").filter((f) => f && f !== "(null)");

  return (
    <Detail
      isLoading={isLoading && !data}
      markdown={markdown}
      navigationTitle={host}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Partitions">
            {(g.partitions ? g.partitions.split(",") : ["—"]).map((p) => (
              <Detail.Metadata.TagList.Item key={p} text={p} color={Color.Blue} />
            ))}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title={`Nodes · ${g.nodes.length}`} text={hostlist} />
          <Detail.Metadata.TagList title="State">
            {stateCounts(g.nodes).map((c) => (
              <Detail.Metadata.TagList.Item key={c.kind} text={`${c.count} ${c.kind}`} color={STATE_TONE[c.kind]} />
            ))}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="Per Node"
            text={[g.gpuCount > 0 ? formatGpuShape(g.gpuCount, g.gpuModel) : "", `${g.cpuTot} CPU`, formatMem(g.memMB)]
              .filter(Boolean)
              .join(" · ")}
            icon={Icon.ComputerChip}
          />
          {features.length ? (
            <Detail.Metadata.TagList title="Features">
              {features.map((f) => (
                <Detail.Metadata.TagList.Item key={f} text={f} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Hostlist" content={hostlist} />
          <Action.CopyToClipboard title="Copy Node Names" content={g.nodes.map((n) => n.name).join(",")} />
          <Action.CopyToClipboard title="Copy Shape Description" content={title} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => revalidate()}
          />
        </ActionPanel>
      }
    />
  );
}

function groupNodes(nodes: SlurmNode[]): Group[] {
  const map = new Map<string, Group>();
  for (const n of nodes) {
    const partitions = [...n.partitions].sort().join(",");
    const key = JSON.stringify([partitions, n.cpuTot, n.realMemoryMB, n.gres, n.features]);
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        partitions,
        cpuTot: n.cpuTot,
        memMB: n.realMemoryMB,
        gres: n.gres,
        gpuModel: gpuModelFromGres(n.gres, n.features),
        gpuCount: gpuCountFromGres(n.gres),
        features: n.features,
        nodes: [],
      };
      map.set(key, g);
    }
    g.nodes.push(n);
  }
  return [...map.values()].sort((a, b) => {
    if (b.gpuCount !== a.gpuCount) return b.gpuCount - a.gpuCount;
    if (b.memMB !== a.memMB) return b.memMB - a.memMB;
    return b.cpuTot - a.cpuTot;
  });
}
