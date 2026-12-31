import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { getMarketTrends } from "../data/get-market-trends";
import { useMarketTrends } from "./use-market-trends";

export function useMarketTrendsWidget() {
  const { data, error, isLoading, revalidate } = useMarketTrends({ showErrorToast: false });

  const actions = (
    <ActionPanel>
      <Action
        title="Show Market Trends"
        icon={Icon.MemoryChip}
        onAction={() => launchCommand({ name: "show-market-trends", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Refresh Prices"
        icon={Icon.ArrowClockwise}
        onAction={() => {
          getMarketTrends.clearCache();
          return revalidate();
        }}
      />
    </ActionPanel>
  );

  const emptyState = error ? (
    <Widget.EmptyState title="Could Not Load RAM Prices" subtitle="Use Refresh Prices to try again." />
  ) : (
    <Widget.EmptyState title="No RAM Market Data" />
  );

  return { series: data?.series ?? [], isLoading, isStale: Boolean(error), actions, emptyState };
}
