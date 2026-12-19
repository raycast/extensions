import type { AgentInfo, HerdrMachine, HerdrSnapshot, HerdrTarget, TabInfo, WorkspaceInfo } from "./types";

export interface MachineSnapshot {
  target: HerdrTarget;
  snapshot: HerdrSnapshot;
}

export interface AggregateError {
  target: HerdrTarget;
  /** Display name when the failure is not about `target` itself. */
  label?: string;
  error: string;
  /** Original failure, retained so callers can inspect HerdrError code/session. */
  cause?: unknown;
}

/** A resource with its server-local IDs plus the target that owns it. */
export type TargetResource<T> = T & {
  target: HerdrTarget;
  /** Server-local id before aggregate prefixing. */
  rawId: string;
  /** Server-local workspace id before aggregate prefixing. */
  rawWorkspaceId: string;
  /** Server-local tab id before aggregate prefixing. */
  rawTabId: string;
};

export interface AggregateSnapshot {
  targets: HerdrTarget[];
  snapshots: MachineSnapshot[];
  errors: AggregateError[];
  workspaces: Array<TargetResource<HerdrSnapshot["workspaces"][number]>>;
  tabs: Array<TargetResource<HerdrSnapshot["tabs"][number]>>;
  panes: Array<TargetResource<HerdrSnapshot["panes"][number]>>;
  agents: Array<TargetResource<HerdrSnapshot["agents"][number]>>;
}

export function localTarget(session: string): Extract<HerdrTarget, { kind: "local" }> {
  return { kind: "local", key: `local:${session}`, label: "Local", session };
}

export function machineTarget(machine: HerdrMachine): Extract<HerdrTarget, { kind: "machine" }> {
  return {
    kind: "machine",
    key: `machine:${machine.id}`,
    label: machine.label,
    session: machine.session,
    machineId: machine.id,
    machineTarget: machine.target,
  };
}

/**
 * Build a collision-free view of several Herdr servers. Raw IDs are scoped to
 * one server and may repeat across machines, so aggregate IDs carry the target
 * key while each row retains its original ID for command routing.
 */
export function aggregateSnapshots(snapshots: MachineSnapshot[]): AggregateSnapshot {
  const targets = snapshots.map((item) => item.target);
  const workspaces: AggregateSnapshot["workspaces"] = [];
  const tabs: AggregateSnapshot["tabs"] = [];
  const panes: AggregateSnapshot["panes"] = [];
  const agents: AggregateSnapshot["agents"] = [];

  for (const { target, snapshot } of snapshots) {
    const prefix = target.key;
    const workspaceIds = new Map<string, string>();
    const tabIds = new Map<string, string>();

    for (const workspace of snapshot.workspaces) {
      const aggregateId = `${prefix}:${workspace.workspace_id}`;
      workspaceIds.set(workspace.workspace_id, aggregateId);
      workspaces.push({
        ...workspace,
        workspace_id: aggregateId,
        target,
        rawId: workspace.workspace_id,
        rawWorkspaceId: workspace.workspace_id,
        rawTabId: "",
      });
    }
    for (const tab of snapshot.tabs) {
      const aggregateId = `${prefix}:${tab.tab_id}`;
      tabIds.set(tab.tab_id, aggregateId);
      tabs.push({
        ...tab,
        tab_id: aggregateId,
        workspace_id: workspaceIds.get(tab.workspace_id) ?? `${prefix}:${tab.workspace_id}`,
        target,
        rawId: tab.tab_id,
        rawWorkspaceId: tab.workspace_id,
        rawTabId: tab.tab_id,
      });
    }
    for (const pane of snapshot.panes) {
      panes.push({
        ...pane,
        pane_id: `${prefix}:${pane.pane_id}`,
        tab_id: tabIds.get(pane.tab_id) ?? `${prefix}:${pane.tab_id}`,
        workspace_id: workspaceIds.get(pane.workspace_id) ?? `${prefix}:${pane.workspace_id}`,
        target,
        rawId: pane.pane_id,
        rawWorkspaceId: pane.workspace_id,
        rawTabId: pane.tab_id,
      });
    }
    for (const agent of snapshot.agents) {
      agents.push({
        ...agent,
        pane_id: `${prefix}:${agent.pane_id}`,
        tab_id: tabIds.get(agent.tab_id) ?? `${prefix}:${agent.tab_id}`,
        workspace_id: workspaceIds.get(agent.workspace_id) ?? `${prefix}:${agent.workspace_id}`,
        target,
        rawId: agent.pane_id,
        rawWorkspaceId: agent.workspace_id,
        rawTabId: agent.tab_id,
      });
    }
  }

  return { targets, snapshots, errors: [], workspaces, tabs, panes, agents };
}

export function targetLabel(target: HerdrTarget): string {
  return target.label;
}

export function targetKeyOf(value: { target: HerdrTarget }): string {
  return value.target.key;
}

/**
 * Whether two target descriptions identify the same server and session.
 * Labels and SSH targets are display/routing metadata, not identity: multiple
 * saved profiles can point at one host with different sessions.
 */
export function sameTarget(a: HerdrTarget, b: HerdrTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "local" && b.kind === "local") return a.session === b.session;
  if (a.kind === "machine" && b.kind === "machine") {
    return a.machineId === b.machineId && a.session === b.session;
  }
  return false;
}

/** Resolve a saved target against the currently reachable aggregate targets. */
export function findTarget(targets: HerdrTarget[], wanted: HerdrTarget): HerdrTarget | undefined {
  return targets.find((target) => sameTarget(target, wanted));
}

/** Reject a cached aggregate that belongs to a different local session. */
export function aggregateMatchesSession(data: AggregateSnapshot | undefined, session: string): boolean {
  return Boolean(data?.targets.some((target) => target.kind === "local" && target.session === session));
}

/** Resolve an agent's aggregate workspace/tab IDs to a readable location. */
export function aggregateAgentLocation(
  agent: Pick<AgentInfo, "pane_id" | "workspace_id" | "tab_id" | "foreground_cwd" | "cwd">,
  workspaces: Array<Pick<WorkspaceInfo, "workspace_id" | "label">>,
  tabs: Array<Pick<TabInfo, "tab_id" | "label">>,
): string {
  const workspace = workspaces.find((item) => item.workspace_id === agent.workspace_id);
  const tab = tabs.find((item) => item.tab_id === agent.tab_id);
  return (
    [workspace?.label, tab?.label].filter(Boolean).join(" › ") || agent.foreground_cwd || agent.cwd || agent.pane_id
  );
}

/** Resolve an agent against the raw per-target snapshot that owns it. */
export function rawAgentLocation(
  agent: Pick<AgentInfo, "pane_id" | "workspace_id" | "tab_id" | "foreground_cwd" | "cwd"> & {
    rawWorkspaceId?: string;
    rawTabId?: string;
  },
  workspaces: Array<Pick<WorkspaceInfo, "workspace_id" | "label">>,
  tabs: Array<Pick<TabInfo, "tab_id" | "label">>,
): string {
  return aggregateAgentLocation(
    {
      ...agent,
      workspace_id: agent.rawWorkspaceId ?? agent.workspace_id,
      tab_id: agent.rawTabId ?? agent.tab_id,
    },
    workspaces,
    tabs,
  );
}

/** Display name for an aggregate failure row. */
export function aggregateErrorLabel(error: Pick<AggregateError, "label" | "target">): string {
  return error.label ?? error.target.label;
}
