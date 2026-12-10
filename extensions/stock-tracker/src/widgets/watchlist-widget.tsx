import { Action, ActionPanel, Widget } from "@raycast/api";

import { StocksActions, staleAccessories } from "./stocks-actions";
import { useWidgetData } from "./use-widget-data";
import { loadWatchlist } from "./watchlist";

export default function WatchlistWidget() {
  const { data, error, refresh, isLoading } = useWidgetData(
    "favorite-quotes-v2",
    async (signal) => ({ stocks: await loadWatchlist(signal), updatedAt: Date.now() }),
    60_000,
  );
  const stale = data ? staleAccessories(error, data.updatedAt) : [];
  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={<StocksActions onRefresh={refresh} />}>
      <Widget.EmptyState title="Stocks" subtitle={error?.message ?? "Add favorites in View Stocks"} />
      {(data?.stocks ?? []).map((stock) => (
        <Widget.List.Item
          key={stock.symbol}
          id={stock.symbol}
          title={stock.symbol}
          icon={stock.icon}
          accessories={[
            ...stale,
            { text: stock.price },
            { text: { value: stock.change, color: stock.icon.tintColor } },
          ]}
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
