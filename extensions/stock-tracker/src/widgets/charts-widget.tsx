import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";

import { useWidgetData } from "./use-widget-data";
import { loadCharts } from "./watchlist";

export default function ChartsWidget() {
  const { data: charts, error, refresh, isLoading } = useWidgetData("favorite-charts-v3", loadCharts, 60_000);
  const actions = (
    <ActionPanel>
      <Action
        title="Open Stocks"
        icon={Icon.LineChart}
        onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
      />
      <Action title="Refresh Stocks" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );
  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title="Stocks" subtitle={error?.message ?? "Add favorites in View Stocks"} />
      {(charts ?? []).map((chart) => (
        <Widget.Charts.Item
          key={chart.symbol}
          title={chart.symbol}
          accessories={[{ text: chart.price }, { text: { value: chart.change, color: chart.color } }]}
          color={chart.color}
          points={chart.points}
        />
      ))}
    </Widget.Charts>
  );
}
