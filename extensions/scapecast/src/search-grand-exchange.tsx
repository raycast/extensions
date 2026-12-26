import { Action, ActionPanel, getPreferenceValues, Grid, Icon, Keyboard, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { ItemActionSections, ItemProfile } from "./components/item-profile";
import { useFavorites } from "./lib/favorites";
import { formatGp, formatShort } from "./lib/format";
import {
  AveragePrice,
  get24hPrices,
  getItems,
  getLatestPrices,
  highAlchProfit,
  Item,
  LatestPrice,
  searchItems,
} from "./lib/prices";
import { useInitialSearch } from "./lib/use-initial-search";
import { useSprites } from "./lib/use-sprites";

// Each item shown costs a sprite download the first time, so pages stay around this size.
const TARGET_RESULTS = 60;
const PLACEHOLDER = "sprite-placeholder.png";

type BrowseMode = "traded" | "valuable" | "alchs";

const BROWSE_MODES: Record<BrowseMode, { title: string; icon: Icon }> = {
  traded: { title: "Most Traded Today", icon: Icon.BarChart },
  valuable: { title: "Most Valuable", icon: Icon.Coins },
  alchs: { title: "Best High Alchs", icon: Icon.Wand },
};

type Prices = { latest: Record<string, LatestPrice>; day: Record<string, AveragePrice> };

export default function SearchGrandExchange(props: LaunchProps) {
  const [query, setQuery] = useInitialSearch(props.fallbackText);
  const [mode, setMode] = useState<BrowseMode>("traded");
  const [refreshCount, setRefreshCount] = useState(0);
  const columns = Number(getPreferenceValues<Preferences.SearchGrandExchange>().columns) || 6;
  const maxResults = Math.ceil(TARGET_RESULTS / columns) * columns;
  const favorites = useFavorites();

  const items = usePromise(getItems);
  const latest = usePromise((count: number) => getLatestPrices(count > 0), [refreshCount]);
  const day = usePromise((count: number) => get24hPrices(count > 0), [refreshCount]);
  const prices = latest.data && day.data ? { latest: latest.data, day: day.data } : undefined;
  const searching = query.trim().length > 0;

  const allItems = items.data ?? [];
  const favoriteItems = favorites.ids
    .map((id) => allItems.find((item) => item.id === id))
    .filter((item): item is Item => item != null);
  const otherItems = allItems.filter((item) => !favorites.ids.includes(item.id));

  let shownFavorites = favoriteItems;
  let results: Item[] = [];
  if (searching) {
    shownFavorites = searchItems(favoriteItems, query, favoriteItems.length);
    results = searchItems(otherItems, query, maxResults);
  } else if (prices) {
    shownFavorites = rank(favoriteItems, mode, prices);
    results = topItems(otherItems, mode, prices, columns, maxResults);
  }

  const sprites = useSprites([...shownFavorites, ...results]);
  const refresh = () => setRefreshCount((count) => count + 1);
  const loadError = items.data && prices ? undefined : (items.error ?? latest.error ?? day.error);
  const retry = () => {
    items.revalidate();
    refresh();
  };

  const renderItem = (item: Item) => {
    const price = latest.data?.[item.id];
    return (
      <Grid.Item
        key={item.id}
        content={{
          value: { source: sprites[item.id] ?? PLACEHOLDER },
          tooltip: `${item.name}: buy ${formatGp(price?.high)} · sell ${formatGp(price?.low)}`,
        }}
        title={item.name}
        subtitle={formatShort(price?.high)}
        actions={
          <ActionPanel>
            <ItemActionSections
              item={item}
              price={price}
              first={<Action.Push title="Show Item Profile" icon={Icon.Sidebar} target={<ItemProfile item={item} />} />}
            />
            <ActionPanel.Section>
              <Action
                title={favorites.isFavorite(item) ? "Remove from Favorites" : "Add to Favorites"}
                icon={favorites.isFavorite(item) ? Icon.StarDisabled : Icon.Star}
                shortcut={Keyboard.Shortcut.Common.Pin}
                onAction={() => favorites.toggle(item)}
              />
              <Action
                title="Refresh Prices"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <Grid
      columns={columns}
      inset={Grid.Inset.Small}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      isLoading={items.isLoading || latest.isLoading || day.isLoading || favorites.isLoading}
      searchBarPlaceholder="Search Grand Exchange items..."
      searchBarAccessory={
        <Grid.Dropdown tooltip="Browse" value={mode} onChange={(value) => setMode(value as BrowseMode)}>
          {Object.entries(BROWSE_MODES).map(([key, { title, icon }]) => (
            <Grid.Dropdown.Item key={key} value={key} title={title} icon={icon} />
          ))}
        </Grid.Dropdown>
      }
    >
      {shownFavorites.length > 0 && <Grid.Section title="Favorites">{shownFavorites.map(renderItem)}</Grid.Section>}
      <Grid.Section
        title={searching ? "Search Results" : BROWSE_MODES[mode].title}
        subtitle={searching ? undefined : "Type to search every item"}
      >
        {results.map(renderItem)}
      </Grid.Section>
      {loadError ? (
        <Grid.EmptyView
          icon={Icon.Warning}
          title="Couldn't load Grand Exchange prices"
          description={loadError.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
            </ActionPanel>
          }
        />
      ) : (
        searching &&
        results.length === 0 &&
        shownFavorites.length === 0 &&
        !items.isLoading && <Grid.EmptyView icon={Icon.MagnifyingGlass} title="No matching items" />
      )}
    </Grid>
  );
}

// Higher is better. Null means the item doesn't belong in that list.
function browseScore(item: Item, mode: BrowseMode, { latest, day }: Prices): number | null {
  const average = day[item.id];
  switch (mode) {
    case "traded":
      // By value traded rather than quantity, so a few expensive trades can outrank many cheap ones.
      return average
        ? average.highPriceVolume * (average.avgHighPrice ?? 0) + average.lowPriceVolume * (average.avgLowPrice ?? 0)
        : null;
    case "valuable":
      return latest[item.id]?.high ?? null;
    case "alchs": {
      // Only items that trade enough to actually buy.
      const volume = average ? average.highPriceVolume + average.lowPriceVolume : 0;
      const profit = highAlchProfit(item, latest);
      return volume >= 1000 && profit != null && profit > 0 ? profit : null;
    }
  }
}

// Favorites that don't belong in the list go last, in the order they were added.
function rank(items: Item[], mode: BrowseMode, prices: Prices): Item[] {
  return items
    .map((item) => ({ item, score: browseScore(item, mode, prices) ?? -Infinity }))
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

function topItems(items: Item[], mode: BrowseMode, prices: Prices, columns: number, limit: number): Item[] {
  const top = items
    .map((item) => ({ item, score: browseScore(item, mode, prices) }))
    .filter((entry): entry is { item: Item; score: number } => entry.score != null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item);
  return top.length > columns ? top.slice(0, top.length - (top.length % columns)) : top;
}
