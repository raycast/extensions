import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { appIcon, tint } from "../lib/look";
import { Agents, AgentSession } from "../lib/types";
import { folderName, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

const waiting = (s: AgentSession) => s.status === "waiting_for_you";

/** The coding agents running now by project, the ones waiting for you first. */
export default function CodingAgentsWidget() {
  const { data, error, isLoading } = useLive<Agents>(["agents"], 5_000);
  const empty = !data
    ? emptyFor(error)
    : { title: "No coding agents running", subtitle: "Claude Code, Codex and Gemini CLI show here" };
  const sessions = [...(data?.sessions ?? [])].sort((a, b) => Number(waiting(b)) - Number(waiting(a))).slice(0, 12);
  const command = () => launchCommand({ name: "coding-agents", type: LaunchType.UserInitiated });
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Show Coding Agents" icon={Icon.Terminal} onAction={command} />
          <Action title="Open Agents in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("agents")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty?.title ?? "No coding agents running"} subtitle={empty?.subtitle} />
      {sessions.map((s) => (
        <Widget.List.Item
          key={String(s.pid)}
          id={String(s.pid)}
          title={folderName(s.project) || s.title || s.agent}
          subtitle={s.agent}
          icon={{
            value: appIcon(s.in, undefined, { source: Icon.Terminal, tintColor: tint("agents") }),
            tooltip: s.in ?? s.agent,
          }}
          accessories={[
            waiting(s)
              ? { text: { value: "waiting", color: Color.Orange }, tooltip: "Waiting for you" }
              : { text: { value: "working", color: Color.Green }, tooltip: s.doing?.replace(/_/g, " ") },
          ]}
          actions={
            <ActionPanel>
              <Action title="Show Coding Agents" icon={Icon.Terminal} onAction={command} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
