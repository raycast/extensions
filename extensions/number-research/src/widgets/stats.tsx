import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { fetchStats } from "../api";

export default function Stats() {
  const { data: stats, isLoading, error, revalidate } = useCachedPromise(() => fetchStats(), []);
  const isStale = Boolean(error);
  const tooltip = isStale ? "Could not refresh, showing the last loaded value" : undefined;
  const topNumber = stats?.top_numbers[0];

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Number Stats"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "view-stats", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action.OpenInBrowser title="Open Number Research" url="https://numberresearch.xyz" />
        </ActionPanel>
      }
    >
      {stats && (
        <>
          <Widget.Stats.Item
            title="Number of the Day"
            value={stats.number_of_the_day}
            isStale={isStale}
            tooltip={tooltip}
          />
          {topNumber && (
            <Widget.Stats.Item
              title="Top Number"
              value={topNumber.number}
              isStale={isStale}
              tooltip={tooltip ?? `${topNumber.search_count.toLocaleString()} searches`}
            />
          )}
          <Widget.Stats.Item
            title="Numbers Discovered"
            value={stats.total_count.toLocaleString()}
            isStale={isStale}
            tooltip={tooltip}
          />
        </>
      )}
      <Widget.EmptyState
        title={error ? "Could not load stats" : "No stats yet"}
        subtitle={error ? "Check your connection to numberresearch.xyz and reload" : undefined}
      />
    </Widget.Stats>
  );
}
