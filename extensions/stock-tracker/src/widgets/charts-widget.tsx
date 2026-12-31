import { Widget } from "@raycast/api";

import { StocksActions, staleAccessories } from "./stocks-actions";
import { useWidgetData } from "./use-widget-data";
import { loadCharts } from "./watchlist";

export default function ChartsWidget() {
  const { data, error, refresh, isLoading } = useWidgetData(
    "favorite-charts-v4",
    async (signal) => ({ charts: await loadCharts(signal), updatedAt: Date.now() }),
    60_000,
  );
  const stale = data ? staleAccessories(error, data.updatedAt) : [];
  return (
    <Widget.Charts isLoading={isLoading} actions={<StocksActions onRefresh={refresh} />}>
      <Widget.EmptyState title="Stocks" subtitle={error?.message ?? "Add favorites in View Stocks"} />
      {(data?.charts ?? []).map((chart) => (
        <Widget.Charts.Item
          key={chart.symbol}
          title={chart.symbol}
          accessories={[...stale, { text: chart.price }, { text: { value: chart.change, color: chart.color } }]}
          color={chart.color}
          points={chart.points}
        />
      ))}
    </Widget.Charts>
  );
}
