import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { loadHistory } from "../lib/history.js";
import { downloadStats } from "../lib/widget-stats.js";

// While the card is on screen it picks up downloads as the other commands record them.
const REFRESH_MS = 30_000;

export default function DownloadStats() {
  const {
    data: stats,
    isLoading,
    error,
    revalidate,
  } = usePromise(async () => downloadStats(await loadHistory(), Date.now()));

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.Stats
      isLoading={isLoading && !stats}
      actions={
        <ActionPanel>
          <Action
            title="Open Download History"
            icon={Icon.Clock}
            onAction={() => launchCommand({ name: "history", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Open Download"
            icon={Icon.Download}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {(stats ?? []).map((stat) => (
        <Widget.Stats.Item key={stat.id} id={stat.id} title={stat.title} value={stat.value} tooltip={stat.tooltip} />
      ))}
      <Widget.EmptyState title="Couldn't read the download history" subtitle={error?.message} />
    </Widget.Stats>
  );
}
