import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { loadHistory } from "../lib/history.js";
import { settleOnStart } from "../lib/jobs/env.js";
import { openCommand } from "../lib/command-actions.js";
import { downloadStats } from "../lib/widget-stats.js";

// While the card is on screen it picks up downloads as the other commands record them.
const REFRESH_MS = 30_000;

export default function DownloadStats() {
  const {
    data: stats,
    isLoading,
    error,
    revalidate,
  } = usePromise(
    async () => {
      // At every refresh: downloads that ended since the last one, with no command open, count from now on.
      await settleOnStart();
      return downloadStats(await loadHistory(), Date.now());
    },
    [],
    { onError: console.error },
  );

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Download History" icon={Icon.Clock} onAction={() => openCommand("history")} />
          <Action title="Open Download" icon={Icon.Download} onAction={() => openCommand("index")} />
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
