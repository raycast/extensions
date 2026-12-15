import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { Notice, WhatsWrong } from "../lib/types";
import { formatHours, formatMemory, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

/** Where each kind of notice is dealt with. */
function place(notice: Notice): { title: string; icon: Icon; run: () => void } {
  const command = (name: string, title: string, icon: Icon) => ({
    title,
    icon,
    run: () => launchCommand({ name, type: LaunchType.UserInitiated }),
  });
  switch (notice.kind) {
    case "idle_servers":
      return command("dev-servers", "Show Dev Servers", Icon.Terminal);
    case "stuck_command":
    case "idle_terminals":
      return command("coding-agents", "Show Coding Agents", Icon.Terminal);
    case "keeping_awake":
      return command("battery", "Show Battery", Icon.Battery);
    default:
      return command("check-my-mac", "Check My Mac", Icon.Heartbeat);
  }
}

/** What Vitals has noticed, one row each with where to deal with it, or that nothing needs you. */
export default function WhatsWrongWidget() {
  const { data, error, isLoading } = useLive<WhatsWrong>(["whats-wrong"], 10_000);
  const empty = !data ? emptyFor(error) : { title: "Nothing needs your attention", subtitle: "Vitals keeps watching" };
  const current = (data?.noticed ?? []).filter((n) => n.still_happening !== false);
  // Idle servers and apps keeping the Mac awake are answers of their own: shown even when no notice names them yet.
  const extra: Notice[] = [];
  const idle = data?.idle_servers ?? [];
  if (idle.length && !current.some((n) => n.kind === "idle_servers")) {
    const held = idle.reduce((sum, s) => sum + (s.memory_mb ?? 0), 0);
    extra.push({
      kind: "idle_servers",
      what: `${idle.length} dev ${idle.length === 1 ? "server is" : "servers are"} idle`,
      currently: `${formatMemory(held)} held`,
    });
  }
  if (!current.some((n) => /awake/i.test(n.kind ?? ""))) {
    for (const awake of data?.keeping_mac_awake ?? []) {
      extra.push({
        kind: "keeping_awake",
        what: `${awake.app} is keeping the Mac awake`,
        currently: awake.held_minutes !== undefined ? `for ${formatHours(awake.held_minutes / 60)}` : undefined,
      });
    }
  }
  const noticed = [...current, ...extra].slice(0, 12);
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Check My Mac"
            icon={Icon.Heartbeat}
            onAction={() => launchCommand({ name: "check-my-mac", type: LaunchType.UserInitiated })}
          />
          <Action title="Open Vitals" icon={Icon.AppWindow} onAction={() => openVitals()} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty?.title ?? "Nothing needs your attention"} subtitle={empty?.subtitle} />
      {noticed.map((notice, index) => {
        const go = place(notice);
        return (
          <Widget.List.Item
            key={`${notice.kind}-${index}`}
            id={`${notice.kind ?? "notice"}-${notice.what}`}
            title={notice.what}
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            accessories={notice.currently ? [{ text: notice.currently }] : undefined}
            actions={
              <ActionPanel>
                <Action title={go.title} icon={go.icon} onAction={go.run} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
