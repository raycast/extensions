import { agentIcon } from "./agent-icon.ts";
import { listAgents, type Agent } from "./rex.ts";
import { compactStatusLabel, waitingFirst } from "./status.ts";

export type Snapshot =
  { status: "loading" } | { status: "failed"; message: string } | { status: "ready"; agents: Agent[] };

export function widgetRows(agents: Agent[], focus: (agent: Agent) => Promise<void>, assetsPath: string) {
  const visible = [...agents].sort(waitingFirst).slice(0, 12);
  return visible.map((agent) => {
    const duplicate = visible.some(
      (other) => other.blockId !== agent.blockId && other.session === agent.session && other.name === agent.name,
    );
    return {
      id: agent.blockId,
      agent,
      title: duplicate ? agent.blockId.slice(-4) + " " + agent.session : agent.session,
      icon: agentIcon(agent.name, assetsPath),
      tooltip: agent.name + " · " + agent.session + " / " + agent.block + " · " + agent.blockId,
      label: compactStatusLabel(agent),
      focus: () => focus(agent),
    };
  });
}

export function monitor(publish: (snapshot: Snapshot) => void, load = listAgents) {
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function refresh() {
    let snapshot: Snapshot;
    try {
      snapshot = { status: "ready", agents: await load() };
    } catch (error) {
      snapshot = { status: "failed", message: error instanceof Error ? error.message : "Rex unavailable." };
    }
    if (!active) return;
    publish(snapshot);
    timer = setTimeout(refresh, 10000);
  }
  void refresh();
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
