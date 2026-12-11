import { Widget } from "@raycast/api";
import { useMarketTrendsWidget } from "../hooks/use-market-trends-widget";
import { formatShortDate, formatUsdPerGb, getTrendAccessory } from "../utils/format";

const OBSERVATION_COUNT = 30;

export default function RamPriceHistory() {
  const { series, isLoading, isStale, actions, emptyState } = useMarketTrendsWidget();

  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      {emptyState}
      {series.map(({ generation, latest, changePercent, history }) => {
        const change = getTrendAccessory(changePercent);
        const price = {
          text: formatUsdPerGb(latest.avgPricePerGb),
          tooltip: isStale
            ? "Refresh failed. Showing cached prices."
            : `RamRadar average on ${formatShortDate(latest.date)}`,
        };

        return (
          <Widget.Charts.Item
            key={generation}
            title={generation}
            points={history.slice(-OBSERVATION_COUNT).map(({ avgPricePerGb }) => avgPricePerGb)}
            accessories={
              changePercent === undefined
                ? [price]
                : [price, { ...change, tooltip: "Change since the previous observation" }]
            }
            color={change.icon.tintColor}
          />
        );
      })}
    </Widget.Charts>
  );
}
