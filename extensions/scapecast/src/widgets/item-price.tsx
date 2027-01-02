import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { formatGp, formatPercent, formatShort } from "../lib/format";
import { toError } from "../lib/refresh-toast";
import {
  cachedTimeseries,
  findItem,
  getItems,
  getLatestPrices,
  getTimeseries,
  Item,
  itemIconUrl,
  itemPricesUrl,
  Timestep,
} from "../lib/prices";
import { showResult } from "../lib/show-result";
import { useSingleFlight } from "../lib/single-flight";
import { getSprite } from "../lib/sprites";

const DAY = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 12;

type Settings = Preferences.Widgets.ItemPrice;

type Range = { days: number; step: Timestep; label: string };

const RANGES: Record<Settings["range"], Range> = {
  "1d": { days: 1, step: "1h", label: "24h" },
  "7d": { days: 7, step: "1h", label: "7d" },
  "30d": { days: 30, step: "6h", label: "30d" },
  "1y": { days: 365, step: "24h", label: "1y" },
};

const HISTORY_FAILED = "Couldn't load price history. Use Reload Prices to try again.";

type Entry = {
  item: Item;
  sprite: string | null;
  buy: number | null;
  sell: number | null;
  change: number | null;
  points: Widget.Charts.Point[];
  start: number;
  span: string;
  historyError: Error | null;
};

async function loadEntries(itemNames: string, range: Range, force = false) {
  const rangeStart = Date.now() - range.days * DAY;
  const [allItems, latest] = await Promise.all([getItems(), getLatestPrices(force)]);
  const names = itemNames
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  const items: Item[] = [];
  const notFound: string[] = [];
  for (const name of names) {
    const item = findItem(allItems, name);
    if (!item) notFound.push(name);
    else if (!items.includes(item)) items.push(item);
  }

  const entries = await Promise.all(
    items.slice(0, MAX_ITEMS).map(async (item): Promise<Entry> => {
      const [history, sprite] = await Promise.all([
        getTimeseries(item.id, range.step, force).then(
          (series) => ({ series, error: null }),
          // Keep the cached history on the chart; the failure is still reported.
          (error) => ({ series: cachedTimeseries(item.id, range.step) ?? [], error: toError(error) }),
        ),
        getSprite(item),
      ]);
      const points = history.series
        .filter((p) => p.timestamp * 1000 >= rangeStart && p.avgHighPrice != null)
        .map((p) => ({ time: p.timestamp * 1000, value: p.avgHighPrice }));
      const buy = latest[item.id]?.high ?? null;
      const first = points[0]?.value;
      const change = buy != null && first ? ((buy - first) / first) * 100 : null;
      // Items with less history than the range (e.g. new releases) get a shorter chart, labelled with its real span.
      const start = points[0]?.time ?? rangeStart;
      const span = start - rangeStart > range.days * DAY * 0.1 ? formatSpan(Date.now() - start) : range.label;
      return {
        item,
        sprite,
        buy,
        sell: latest[item.id]?.low ?? null,
        change,
        points,
        start,
        span,
        historyError: history.error,
      };
    }),
  );
  return { entries, notFound };
}

export default function ItemPriceWidget() {
  const settings = getPreferenceValues<Settings>();
  const range = RANGES[settings.range] ?? RANGES["1d"];
  // Errors are shown on the card rather than as toasts.
  const { data, isLoading, error, revalidate, mutate } = usePromise(loadEntries, [settings.items, range], {
    onError: () => undefined,
  });

  useEffect(() => {
    const timer = setInterval(revalidate, 60 * 1000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const [reloadError, setReloadError] = useState<Error>();
  // A second Reload while one is running is ignored, so an older response can't replace a newer one.
  const reload = useSingleFlight(async () => {
    // Show what the reload fetched rather than fetching again, and keep the current data if it failed.
    try {
      const fresh = await loadEntries(settings.items, range, true);
      mutate(...showResult(fresh));
      setReloadError(fresh.entries.find((entry) => entry.historyError)?.historyError ?? undefined);
    } catch (error) {
      setReloadError(toError(error));
    }
  });
  const reloadNote = reloadError ? ` Last reload failed: ${reloadError.message}.` : "";

  const entries = data?.entries ?? [];
  const loading = isLoading && !data;

  let emptyState = null;
  if (data && entries.length === 0) {
    const subtitle = data.notFound.length
      ? `Couldn't find: ${data.notFound.join(", ")}. Check the item names in Widget Settings.`
      : "Add item names or IDs in Widget Settings.";
    emptyState = <Widget.EmptyState title="No items to show" subtitle={subtitle} />;
  } else if (!data && error) {
    emptyState = <Widget.EmptyState title="Couldn't load prices" subtitle={(reloadError ?? error).message} />;
  }

  const cardActions = (
    <ActionPanel>
      <Action title="Reload Prices" icon={Icon.ArrowClockwise} onAction={reload} />
      <Action
        title="Open Search Grand Exchange"
        icon={Icon.Coins}
        onAction={() => launchCommand({ name: "search-grand-exchange", type: LaunchType.UserInitiated })}
      />
    </ActionPanel>
  );

  if (settings.layout === "chart") {
    return (
      <Widget.Charts isLoading={loading} actions={cardActions}>
        {entries.map((entry) => (
          <Widget.Charts.Item
            key={entry.item.id}
            id={String(entry.item.id)}
            title={entry.item.name}
            points={entry.points}
            start={entry.start}
            end={Date.now()}
            color={changeColor(entry.change)}
            accessories={[
              { icon: spriteIcon(entry), text: formatShort(entry.buy), tooltip: priceTooltip(entry) + reloadNote },
              {
                text: { value: formatPercent(entry.change), color: changeColor(entry.change) },
                tooltip: entry.historyError ? HISTORY_FAILED : `Change over ${entry.span}`,
              },
            ]}
            actions={<ItemActions entry={entry} />}
          />
        ))}
        {emptyState}
      </Widget.Charts>
    );
  }

  // A ring card shows the icon, then the value with the subtitle under it, and the title only on hover. So the name
  // goes in the value.
  return (
    <Widget.Gauges isLoading={loading} variant={Widget.Gauges.Variant.Ring} actions={cardActions}>
      {entries.map((entry) => (
        <Widget.Gauges.Item
          key={entry.item.id}
          id={String(entry.item.id)}
          title={entry.item.name}
          value={entry.item.name}
          subtitle={`${formatShort(entry.buy)} · ${formatPercent(entry.change)}`}
          icon={spriteIcon(entry)}
          fraction={rangePosition(entry)}
          color={changeColor(entry.change)}
          tooltip={
            entry.historyError
              ? `${priceTooltip(entry)}. ${HISTORY_FAILED}${reloadNote}`
              : `${priceTooltip(entry)}. The ring shows where the price sits between its ${entry.span} low and high.${reloadNote}`
          }
          actions={<ItemActions entry={entry} />}
        />
      ))}
      {emptyState}
    </Widget.Gauges>
  );
}

function ItemActions({ entry: { item, buy } }: { entry: Entry }) {
  return (
    <ActionPanel>
      <Action
        title="Open in Search Grand Exchange"
        icon={Icon.Coins}
        onAction={() =>
          launchCommand({ name: "search-grand-exchange", type: LaunchType.UserInitiated, fallbackText: item.name })
        }
      />
      <Action.OpenInBrowser icon={Icon.Globe} title="Open on Prices Site" url={itemPricesUrl(item)} />
      {buy != null && <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Buy Price" content={String(buy)} />}
    </ActionPanel>
  );
}

function spriteIcon({ item, sprite }: Entry) {
  return { source: sprite ?? itemIconUrl(item), fallback: Icon.Coins };
}

function priceTooltip({ item, buy, sell }: Entry): string {
  return `${item.name}: buy ${formatGp(buy)} · sell ${formatGp(sell)}`;
}

// 0 when the price is at the range's low, 1 at its high.
function rangePosition({ buy, points }: Entry): number | undefined {
  const values = points.map((p) => p.value).filter((value): value is number => value != null);
  if (buy == null || values.length < 2) return undefined;
  const low = Math.min(...values, buy);
  const high = Math.max(...values, buy);
  return high === low ? 1 : (buy - low) / (high - low);
}

function changeColor(change: number | null) {
  if (change == null) return undefined;
  return change >= 0 ? Color.Green : Color.Red;
}

function formatSpan(milliseconds: number): string {
  const hours = Math.max(1, Math.round(milliseconds / (60 * 60 * 1000)));
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}
