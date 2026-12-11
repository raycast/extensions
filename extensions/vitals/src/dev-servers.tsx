import { Action, ActionPanel, Color, Icon, List, showToast, Toast, confirmAlert, Alert } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError, measuredText } from "./lib/components";
import { Projects } from "./lib/types";
import {
  folderName,
  formatHours,
  formatMemory,
  formatPercent,
  quitThroughVitals,
  runVitals,
  tildePath,
  vitals,
} from "./lib/vitals";

export default function DevServersCommand() {
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<Projects>(["projects"]));
  if (error && !data) {
    return (
      <List>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }
  const idle = data?.idle_servers ?? [];
  const idleMemory = idle.reduce((sum, server) => sum + (server.memory_mb ?? 0), 0);

  const stopAllIdle = async () => {
    if (!idle.length) return;
    const yes = await confirmAlert({
      title: `Stop ${idle.length === 1 ? "this idle server" : `${idle.length} idle servers`}?`,
      message: `Vitals checks each one first and leaves out anything it shouldn't stop. Frees about ${formatMemory(idleMemory)}.`,
      primaryAction: { title: "Stop", style: Alert.ActionStyle.Destructive },
    });
    if (!yes) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Stopping idle servers…" });
    try {
      await runVitals(["stop", "--idle", "--yes"], 60_000);
      toast.style = Toast.Style.Success;
      toast.title = "Stopped the idle servers";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't stop them all";
      toast.message = error instanceof Error ? error.message : String(error);
    }
    revalidate();
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter projects and servers">
      {idle.length > 0 && (
        <List.Section title="Sitting idle" subtitle={`${formatMemory(idleMemory)} held`}>
          {idle.map((server) => (
            <List.Item
              key={`idle-${server.pid}`}
              title={folderName(server.project) || server.name}
              subtitle={server.project ? server.name : undefined}
              icon={{ source: Icon.Hourglass, tintColor: Color.Yellow }}
              accessories={[
                ...(server.ports ?? []).slice(0, 2).map((port) => ({ text: `:${port}` })),
                { text: formatHours(server.running_hours), icon: Icon.Clock, tooltip: "Running for" },
                { text: { value: formatMemory(server.memory_mb), color: Color.PrimaryText } },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Stop"
                    icon={Icon.Stop}
                    style={Action.Style.Destructive}
                    onAction={async () =>
                      (await quitThroughVitals({ pid: server.pid }, `${server.name} (${server.pid})`)) && revalidate()
                    }
                  />
                  <Action
                    title="Stop All Idle Servers"
                    icon={Icon.Stop}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                    onAction={stopAllIdle}
                  />
                  {server.project && <Action.ShowInFinder title="Show Project in Finder" path={server.project} />}
                  <Action.CopyToClipboard title="Copy PID" content={String(server.pid)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Projects" subtitle={measuredText(data?.measured_seconds_ago)}>
        {(data?.projects ?? []).map((project) => (
          <List.Item
            key={project.path}
            title={project.name || folderName(project.path)}
            subtitle={tildePath(project.path)}
            icon={{ source: Icon.Folder, tintColor: Color.Blue }}
            keywords={[...(project.apps ?? []), ...(project.ports ?? []).map(String)]}
            accessories={[
              ...(project.ports ?? []).slice(0, 3).map((port) => ({ text: `:${port}` })),
              { text: formatMemory(project.memory_mb) },
              { text: formatPercent(project.cpu_percent), tooltip: "CPU" },
            ]}
            actions={
              <ActionPanel>
                <Action.ShowInFinder path={project.path} />
                <Action.Open
                  title="Open in Terminal"
                  target={project.path}
                  application="Terminal"
                  icon={Icon.Terminal}
                />
                {project.ports?.[0] && (
                  <Action.OpenInBrowser title="Open in Browser" url={`http://localhost:${project.ports[0]}`} />
                )}
                <Action.CopyToClipboard title="Copy Path" content={project.path} />
                {idle.length > 0 && (
                  <Action
                    title="Stop All Idle Servers"
                    icon={Icon.Stop}
                    style={Action.Style.Destructive}
                    onAction={stopAllIdle}
                  />
                )}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {data && !data.projects.length && !idle.length && (
        <List.EmptyView icon={Icon.Folder} title="Nothing is running in a project folder" />
      )}
    </List>
  );
}
