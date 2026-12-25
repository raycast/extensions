import {
  environment,
  Action,
  ActionPanel,
  closeMainWindow,
  Icon,
  type LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { agentIcon } from "./agent-icon";
import { focusAgent, type Client } from "./focus";
import type { Snapshot } from "./monitor";
import { listAgents, type Agent } from "./rex";
import { searchAgents } from "./search";
import { isWaiting, statusLabel } from "./status";

function FocusAction({ agent, clientId }: { agent: Agent; clientId?: string }) {
  const { push } = useNavigation();

  async function focus() {
    try {
      const result = await focusAgent(agent, clientId);
      if (result.status === "choose") {
        await push(<ClientList agent={agent} clients={result.clients} />);
      } else {
        await closeMainWindow();
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Unable to Focus Agent",
        message: error instanceof Error ? error.message : "Rex unavailable.",
      });
    }
  }

  return <Action title="Focus in Rex" icon={Icon.ArrowRight} onAction={focus} />;
}

function ClientList({ agent, clients }: { agent: Agent; clients: Client[] }) {
  return (
    <List navigationTitle="Choose a Rex Window">
      {clients.map((client) => (
        <List.Item
          key={client.id}
          title={client.label}
          subtitle={client.id}
          actions={
            <ActionPanel>
              <FocusAction agent={agent} clientId={client.id} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function ListAgents({
  launchContext,
}: LaunchProps<{ launchContext: { blockId?: string; waitingOnly?: boolean } }>) {
  const waitingOnly = launchContext?.waitingOnly === true;
  const [snapshot, setSnapshot] = useState<Snapshot>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState(launchContext?.blockId);

  useEffect(() => {
    let active = true;
    setSnapshot({ status: "loading" });
    listAgents().then(
      (agents) => {
        if (active) setSnapshot({ status: "ready", agents });
      },
      (error: unknown) => {
        if (active)
          setSnapshot({ status: "failed", message: error instanceof Error ? error.message : "Rex unavailable." });
      },
    );
    return () => {
      active = false;
    };
  }, [revision]);

  const actions = (agent?: Agent) => (
    <ActionPanel>
      {agent && <FocusAction agent={agent} />}
      <Action
        title="Refresh Agents"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => setRevision((value) => value + 1)}
      />
    </ActionPanel>
  );

  const agents = snapshot.status === "ready" ? snapshot.agents : [];
  const { visible, selectedItemId, unmatched } = searchAgents(agents, query, waitingOnly, selection);
  const unavailable = agents.some((agent) => agent.state === "unavailable");
  return (
    <List
      navigationTitle={waitingOnly ? "Waiting Agents" : "List Agents"}
      isLoading={snapshot.status === "loading"}
      filtering={false}
      searchBarPlaceholder="Search by agent, session, pane, or ID"
      searchText={query}
      onSearchTextChange={setQuery}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => {
        if (snapshot.status === "ready") setSelection(id ?? undefined);
      }}
    >
      {snapshot.status === "failed" && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Unable to Load Agents"
          description={snapshot.message}
          actions={actions()}
        />
      )}
      {unmatched && (
        <List.EmptyView title="No Matching Agents" description="Try another name or ID." actions={actions()} />
      )}
      {snapshot.status === "ready" && !unmatched && visible.length === 0 && (
        <List.EmptyView
          title={unavailable ? "Status Unavailable" : waitingOnly ? "No Waiting Agents" : "No Local Agents"}
          description={waitingOnly ? "Refresh to check again." : "Start an agent in Rex, then refresh."}
          actions={actions()}
        />
      )}
      {visible.map((agent) => (
        <List.Item
          key={agent.blockId}
          id={agent.blockId}
          icon={agentIcon(agent.name, environment.assetsPath)}
          title={agent.name}
          subtitle={agent.session + " / " + agent.block}
          accessories={[
            { text: agent.windowId.slice(-6), tooltip: "Tab " + agent.windowId },
            { text: agent.blockId.slice(-6), tooltip: "Pane " + agent.blockId },
            ...(agent.reportedAt
              ? [{ date: new Date(agent.reportedAt), tooltip: "Reported " + agent.reportedAt }]
              : []),
            isWaiting(agent) ? { tag: statusLabel(agent) } : { text: statusLabel(agent) },
          ]}
          actions={actions(agent)}
        />
      ))}
    </List>
  );
}
