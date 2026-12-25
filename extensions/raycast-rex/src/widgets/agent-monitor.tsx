import {
  environment,
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  Icon,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { focusAgent } from "../focus";
import { monitor, type Snapshot, widgetRows } from "../monitor";
import type { Agent } from "../rex";
import { isWaiting, statusLabel } from "../status";

async function openList(blockId?: string) {
  await launchCommand({ name: "list-agents", type: LaunchType.UserInitiated, context: { blockId } });
}

async function focus(agent: Agent) {
  try {
    const result = await focusAgent(agent);
    if (result.status === "choose") await openList(agent.blockId);
    else await closeMainWindow();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Unable to Focus Agent",
      message: error instanceof Error ? error.message : "Rex unavailable.",
    });
  }
}

export default function AgentMonitor() {
  const [snapshot, setSnapshot] = useState<Snapshot>({ status: "loading" });
  useEffect(() => monitor(setSnapshot), []);

  const rows = snapshot.status === "ready" ? widgetRows(snapshot.agents, focus, environment.assetsPath) : [];
  return (
    <Widget.List
      layout="rows"
      isLoading={snapshot.status === "loading"}
      actions={
        <ActionPanel>
          <Action title="List Agents" icon={Icon.List} onAction={() => openList()} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={snapshot.status === "failed" ? "Unable to Load Agents" : "No Local Agents"}
        subtitle={snapshot.status === "failed" ? snapshot.message : "Start an agent in Rex."}
      />
      {rows.map(({ id, agent, title, icon, tooltip, label, focus }) => (
        <Widget.List.Item
          key={id}
          id={id}
          title={title}
          icon={{ value: icon, tooltip }}
          accessories={[
            {
              text: isWaiting(agent) ? { value: label, color: Color.Orange } : label,
              tooltip: [statusLabel(agent), agent.reportedAt].filter(Boolean).join(" · "),
            },
          ]}
          actions={
            <ActionPanel>
              <Action title="Focus in Rex" icon={Icon.ArrowRight} onAction={focus} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
