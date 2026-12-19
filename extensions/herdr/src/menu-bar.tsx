import {
  Icon,
  Keyboard,
  LaunchType,
  MenuBarExtra,
  launchCommand,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useAggregateSnapshot } from "./hooks/use-aggregate-snapshot";
import { agentIcon, agentName } from "./lib/agent-appearance";
import { aggregateErrorLabel, rawAgentLocation } from "./lib/aggregate";
import { focusResource, formatHerdrError } from "./lib/herdr";
import { getHerdrPreferences } from "./lib/preferences";
import { launchHerdrInTerminal, revealFocusedHerdr } from "./lib/terminal";
import type { AgentInfo, AgentStatus, HerdrSnapshot, HerdrTarget } from "./lib/types";
import { statusIcon, statusTitle } from "./lib/ui";

const DISPLAYED_STATUSES: AgentStatus[] = ["blocked", "done", "working", "unknown"];

type TargetedAgent = AgentInfo & {
  target: HerdrTarget;
  rawId?: string;
  rawWorkspaceId?: string;
  rawTabId?: string;
};

async function reportFailure(error: unknown): Promise<void> {
  const formatted = formatHerdrError(error);
  const title = formatted.message ? `${formatted.title}: ${formatted.message}` : formatted.title;
  await showHUD(title).catch(() => undefined);
}

async function focusAgent(agent: TargetedAgent): Promise<void> {
  try {
    const agentId = agent.rawId ?? agent.pane_id;
    await focusResource("agent", agentId, agent.target);
    await revealFocusedHerdr(agent.target, () => focusResource("agent", agentId, agent.target));
  } catch (error) {
    await reportFailure(error);
  }
}

async function openHerdr(target?: HerdrTarget): Promise<void> {
  try {
    await launchHerdrInTerminal([], { target });
  } catch (error) {
    await reportFailure(error);
  }
}

function AgentItem({ agent, snapshot }: { agent: TargetedAgent; snapshot: HerdrSnapshot }) {
  const location = rawAgentLocation(agent, snapshot.workspaces, snapshot.tabs);
  return (
    <MenuBarExtra.Item
      icon={agentIcon(agent.agent)}
      title={agentName(agent)}
      subtitle={`${agent.target.label} · ${location}`}
      tooltip={`${statusTitle(agent.agent_status)} · ${agent.target.label} · ${location}`}
      onAction={() => void focusAgent(agent)}
    />
  );
}

function targetSnapshot(data: ReturnType<typeof useAggregateSnapshot>["data"], target: HerdrTarget) {
  return data?.snapshots.find((item) => item.target.key === target.key)?.snapshot;
}

export default function Command() {
  const snapshot = useAggregateSnapshot();
  const data = snapshot.data;
  const agents = (data?.agents || []) as TargetedAgent[];
  const targets = data?.targets || [];
  const groups = new Map<AgentStatus, TargetedAgent[]>(
    (["blocked", "done", "working", "idle", "unknown"] as AgentStatus[]).map((status) => [
      status,
      agents.filter((agent) => agent.agent_status === status),
    ]),
  );
  const blocked = groups.get("blocked") || [];
  const done = groups.get("done") || [];
  const working = groups.get("working") || [];
  const idle = groups.get("idle") || [];
  const unknown = groups.get("unknown") || [];
  const significantCount = blocked.length + done.length + working.length + unknown.length;
  const visible = getHerdrPreferences().showIdleInMenuBar !== false || significantCount > 0;
  const leadingStatus: AgentStatus | undefined =
    blocked.length > 0
      ? "blocked"
      : done.length > 0
        ? "done"
        : working.length > 0
          ? "working"
          : unknown.length > 0
            ? "unknown"
            : undefined;
  const leadingCount = leadingStatus ? groups.get(leadingStatus)?.length : undefined;

  if (!visible) return null;

  const sections = targets.map((target) => ({ target, snapshot: targetSnapshot(data, target) }));

  return (
    <MenuBarExtra
      isLoading={snapshot.isLoading}
      icon={leadingStatus ? statusIcon(leadingStatus) : Icon.Terminal}
      title={leadingCount ? String(leadingCount) : undefined}
      tooltip={
        snapshot.error
          ? "Herdr is unavailable"
          : [
              "Herdr",
              `${targets.length} target${targets.length === 1 ? "" : "s"}`,
              `${blocked.length} need attention`,
              `${done.length} done`,
              `${working.length} working`,
              `${idle.length} idle`,
              `${unknown.length} unknown`,
            ].join(" · ")
      }
    >
      {snapshot.error ? (
        <MenuBarExtra.Item
          title="Herdr Unavailable — Open Herdr"
          icon={Icon.ExclamationMark}
          onAction={() => void openHerdr()}
        />
      ) : null}

      {snapshot.errors.map((item) => (
        <MenuBarExtra.Item
          key={`error:${item.target.key}:${item.error}`}
          title={`${aggregateErrorLabel(item)} Unavailable`}
          icon={Icon.ExclamationMark}
          tooltip={item.error}
        />
      ))}

      {sections.map(({ target, snapshot: targetData }) => {
        if (!targetData) return null;
        return DISPLAYED_STATUSES.map((status) => {
          const group = agents.filter((agent) => agent.target.key === target.key && agent.agent_status === status);
          if (group.length === 0) return null;
          return (
            <MenuBarExtra.Section
              key={`${target.key}:${status}`}
              title={`${statusTitle(status)} · ${target.label} (${group.length})`}
            >
              {group.map((agent) => (
                <AgentItem key={agent.pane_id} agent={agent} snapshot={targetData} />
              ))}
            </MenuBarExtra.Section>
          );
        });
      })}

      {sections.map(({ target, snapshot: targetData }) => {
        if (!targetData) return null;
        const group = idle.filter((agent) => agent.target.key === target.key);
        if (group.length === 0) return null;
        return (
          <MenuBarExtra.Section key={`${target.key}:idle`}>
            <MenuBarExtra.Submenu title={`Idle · ${target.label} (${group.length})…`} icon={statusIcon("idle")}>
              {group.map((agent) => (
                <AgentItem key={agent.pane_id} agent={agent} snapshot={targetData} />
              ))}
            </MenuBarExtra.Submenu>
          </MenuBarExtra.Section>
        );
      })}

      {!snapshot.isLoading && !snapshot.error && agents.length === 0 ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title="No Live Agents" icon={Icon.Circle} />
        </MenuBarExtra.Section>
      ) : null}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Dashboard"
          icon={Icon.List}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => void launchCommand({ name: "dashboard", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Start Agent"
          icon={Icon.Person}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => void launchCommand({ name: "start-agent", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Prompt Agent"
          icon={Icon.Message}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() => void launchCommand({ name: "prompt-agent", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Open Herdr"
          icon={Icon.Terminal}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => void openHerdr()}
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => void snapshot.revalidate()}
        />
        <MenuBarExtra.Item
          title="Manage Sessions…"
          icon={Icon.Switch}
          onAction={() => void launchCommand({ name: "sessions", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
