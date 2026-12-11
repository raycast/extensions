import { Widget } from "@raycast/api";
import { useMarketTrendsWidget } from "../hooks/use-market-trends-widget";
import { formatShortDate, formatUsdPerGb } from "../utils/format";

export default function LatestRamPrices() {
  const { series, isLoading, isStale, actions, emptyState } = useMarketTrendsWidget();

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {emptyState}
      {series.map(({ generation, latest }) => (
        <Widget.Stats.Item
          key={generation}
          title={generation}
          value={formatUsdPerGb(latest.avgPricePerGb)}
          isStale={isStale}
          tooltip={`RamRadar average on ${formatShortDate(latest.date)}`}
        />
      ))}
    </Widget.Stats>
  );
}
