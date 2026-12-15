import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand, open } from "@raycast/api";
import { tint } from "../lib/look";
import { Projects } from "../lib/types";
import { formatHours, formatMemory, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

/** Project folders with something listening, the ones nobody has used for a while first. */
export default function DevServersWidget() {
  const { data, error, isLoading } = useLive<Projects>(["projects"], 10_000);
  const empty = !data
    ? emptyFor(error)
    : { title: "No dev servers running", subtitle: "Projects with a port open show here" };
  // An idle server belongs to the project whose folder it runs in: matched by path, then by name.
  const idleServers = data?.idle_servers ?? [];
  const idleFor = (p: { path: string; name: string }) =>
    idleServers.find((s) => s.path === p.path) ?? idleServers.find((s) => s.project === p.name);
  const projects = (data?.projects ?? [])
    .filter((p) => p.ports?.length)
    .sort(
      (a, b) => Number(Boolean(idleFor(b))) - Number(Boolean(idleFor(a))) || (b.memory_mb ?? 0) - (a.memory_mb ?? 0),
    )
    .slice(0, 12);
  const command = () => launchCommand({ name: "dev-servers", type: LaunchType.UserInitiated });
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Show Dev Servers" icon={Icon.Terminal} onAction={command} />
          <Action title="Open Developer in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("projects")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty?.title ?? "No dev servers running"} subtitle={empty?.subtitle} />
      {projects.map((p) => {
        const quiet = idleFor(p);
        const port = p.ports?.[0];
        return (
          <Widget.List.Item
            key={p.path}
            id={p.path}
            title={p.name}
            subtitle={port ? { value: `:${port}`, color: tint("network") } : undefined}
            icon={{ source: Icon.Terminal, tintColor: quiet ? Color.Orange : tint("network") }}
            accessories={[
              quiet?.idle_minutes !== undefined
                ? { text: { value: `idle ${formatHours(quiet.idle_minutes / 60)}`, color: Color.Orange } }
                : { text: formatMemory(p.memory_mb) },
            ]}
            actions={
              <ActionPanel>
                {port && (
                  <Action title="Open in Browser" icon={Icon.Globe} onAction={() => open(`http://localhost:${port}`)} />
                )}
                <Action title="Show Dev Servers" icon={Icon.Terminal} onAction={command} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
