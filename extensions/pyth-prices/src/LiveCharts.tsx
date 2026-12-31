import { ActionPanel, Icon, Widget } from "@raycast/api";
import type { ReactNode } from "react";
import { OpenCommand, OpenInTerminal, UpgradePlan } from "./actions";
import { chartLabels } from "./chartLabels";
import { livePricePlans } from "./consts";
import { upgradeError } from "./openStream";
import type { Timeframe } from "./timeframe";
import { useLivePrices } from "./useLivePrices";
import type { Watchlist } from "./watchlistStore";

type Props = {
  watchlist: Watchlist;
  timeframe: Timeframe;
  attempt: number;
  actions: ReactNode;
};

export function LiveCharts({ watchlist, timeframe, attempt, actions }: Props) {
  const frame = useLivePrices(watchlist.feeds, attempt, timeframe);
  const needsUpgrade = frame?.error === upgradeError;

  return (
    <Widget.Charts
      actions={
        <ActionPanel>
          {needsUpgrade && <UpgradePlan />}
          {actions}
        </ActionPanel>
      }
      isLoading={!frame}
    >
      <Widget.EmptyState
        subtitle={needsUpgrade ? livePricePlans : watchlist.name}
        title={frame?.error ?? "Waiting for prices"}
      />
      {frame?.charts.map((chart) => {
        const feed = watchlist.feeds.find(
          (item) => item.pyth_lazer_id === chart.id,
        );
        return (
          feed && (
            <Widget.Charts.Item
              id={String(chart.id)}
              key={chart.id}
              {...chartLabels(feed.symbol, chart, timeframe)}
              actions={
                <ActionPanel>
                  <OpenCommand
                    context={{ feedId: chart.id }}
                    icon={Icon.LineChart}
                    name="live-prices"
                    title="View Live Prices"
                  />
                  <OpenInTerminal symbol={feed.symbol} />
                  {chart.channel === "polled" && (
                    <UpgradePlan title="Upgrade for Live Streaming" />
                  )}
                </ActionPanel>
              }
              end={chart.end}
              points={chart.points}
              start={chart.start}
            />
          )
        );
      })}
    </Widget.Charts>
  );
}
