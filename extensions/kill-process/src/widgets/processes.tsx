import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { fetchRunningProcesses } from "../utils/process";
import { formatCpu, formatMemory } from "../utils/format";
import { selectProcesses, SortBy } from "../utils/process-list";

export default function ProcessesWidget({ sortBy }: { sortBy: SortBy }) {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchRunningProcesses, [], { onError: () => {} });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 10_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const processes = selectProcesses(data ?? [], {
    query: "",
    sortBy,
    searchInPaths: false,
    searchInPid: false,
    prioritizeApps: false,
  }).slice(0, 8);
  const openManager = () => launchCommand({ name: "index", type: LaunchType.UserInitiated });
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Kill Process" icon={Icon.List} onAction={openManager} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={error ? "Couldn't read processes" : "No processes"} subtitle={error?.message} />
      {processes.map((item) => (
        <Widget.List.Item
          key={item.id}
          id={String(item.id)}
          title={item.processName}
          subtitle={`PID ${item.id}`}
          icon={Icon.Gear}
          accessories={[{ text: sortBy === "memory" ? formatMemory(item.mem) : formatCpu(item.cpu) }]}
          actions={
            <ActionPanel>
              <Action title="Open Kill Process" icon={Icon.List} onAction={openManager} />
              <Action.CopyToClipboard title="Copy PID" content={String(item.id)} />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
