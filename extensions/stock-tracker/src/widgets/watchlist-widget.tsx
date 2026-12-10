import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";

import { useWidgetData } from "./use-widget-data";
import { loadWatchlist } from "./watchlist";

export default function WatchlistWidget() {
  const { data: stocks, error, refresh, isLoading } = useWidgetData("favorite-quotes-v1", loadWatchlist, 60_000);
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
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title="Stocks" subtitle={error?.message ?? "Add favorites in View Stocks"} />
      {(stocks ?? []).map((stock) => (
        <Widget.List.Item
          key={stock.symbol}
          id={stock.symbol}
          title={stock.symbol}
          icon={stock.icon}
          accessories={[{ text: stock.price }, { text: { value: stock.change, color: stock.icon.tintColor } }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Stock"
                url={`https://finance.yahoo.com/quote/${encodeURIComponent(stock.symbol)}/`}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
