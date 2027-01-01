import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode } from "react";
import { formatGp, formatGpSigned, formatNumber, formatPercent, sparkline, timeAgo } from "../lib/format";
import {
  getTaxExemptNames,
  getTimeseries,
  highAlchProfit,
  isTaxExempt,
  Item,
  itemPricesUrl,
  itemWikiUrl,
  LatestPrice,
  marginAfterTax,
  TimeseriesPoint,
} from "../lib/prices";
import { getSprite, spriteMarkdown } from "../lib/sprites";
import { usePrices } from "../lib/use-prices";
import { commandShortcut } from "../lib/shortcuts";

const DAY = 24 * 60 * 60;
const PERIODS = [
  { label: "1d", days: 1 },
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "1y", days: 365 },
];

export function ItemProfile({ item }: { item: Item }) {
  const prices = usePrices();
  const { data: exemptNames } = usePromise(getTaxExemptNames, [], {
    failureToastOptions: { title: "Couldn't check the tax exemption", message: "Margin after tax assumes the 2% tax." },
  });
  const { data: series, isLoading: historyLoading } = usePromise(getTimeseries, [item.id, "24h"]);
  const { data: sprite } = usePromise(getSprite, [item]);
  const isLoading = historyLoading || prices.isLoading;

  const latest = prices.data?.latest ?? {};
  const day = prices.data?.day[item.id];
  const price = latest[item.id];
  const high = price?.high ?? null;
  const low = price?.low ?? null;
  const volume = day ? day.highPriceVolume + day.lowPriceVolume : null;

  const points = (series ?? []).filter((p) => midPrice(p) != null);
  const daily = points.map((p) => midPrice(p)!);
  const weekly = daily.filter((_, i) => (daily.length - 1 - i) % 7 === 0);
  const current = average(high, low) ?? daily[daily.length - 1] ?? null;
  const changes = PERIODS.map(({ label, days }) => {
    const then = pointNear(points, Date.now() / 1000 - days * DAY);
    const thenPrice = then ? midPrice(then) : null;
    return { label, change: current != null && thenPrice ? ((current - thenPrice) / thenPrice) * 100 : null };
  });

  let history = "_No price history available._";
  if (historyLoading) {
    history = "_Loading price history..._";
  } else if (daily.length > 0) {
    history = [
      "**Last 30 days**",
      "```\n" + sparkline(daily.slice(-30)) + "\n```",
      "**Last year**",
      "```\n" + sparkline(weekly) + "\n```",
      `1 year range: ${formatGp(Math.min(...daily))} – ${formatGp(Math.max(...daily))}`,
    ].join("\n\n");
  }

  const markdown = [
    `# ${item.name}`,
    item.examine ? `*${item.examine}*` : "",
    spriteMarkdown(sprite, item.name),
    `## Buy ${formatGp(high)}  ·  Sell ${formatGp(low)}`,
    `Bought ${timeAgo(price?.highTime)} · Sold ${timeAgo(price?.lowTime)}`,
    "## Price History",
    history,
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={`${item.name} | Grand Exchange`}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Link title="OSRS Wiki" text={item.name} target={itemWikiUrl(item)} />
          <Detail.Metadata.Link title="Real-time Prices" text={`Item ${item.id}`} target={itemPricesUrl(item)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.TagList title="Price Change">
            {changes.map(({ label, change }) => (
              <Detail.Metadata.TagList.Item
                key={label}
                text={`${label} ${formatPercent(change)}`}
                color={
                  change == null || Math.abs(change) < 0.05 ? Color.SecondaryText : change > 0 ? Color.Green : Color.Red
                }
              />
            ))}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Margin" text={formatGp(high != null && low != null ? high - low : null)} />
          <Detail.Metadata.Label
            title="Margin After Tax"
            text={coloredGp(marginAfterTax(price, isTaxExempt(item, exemptNames ?? [])))}
          />
          <Detail.Metadata.Label
            title="Buy Limit"
            text={item.limit != null ? `${formatNumber(item.limit)} per 4h` : "Unknown"}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="24h Average Buy" text={formatGp(day?.avgHighPrice)} />
          <Detail.Metadata.Label title="24h Average Sell" text={formatGp(day?.avgLowPrice)} />
          <Detail.Metadata.Label title="24h Volume" text={formatNumber(volume)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="High Alch" text={formatGp(item.highalch)} />
          <Detail.Metadata.Label title="High Alch Profit" text={coloredGp(highAlchProfit(item, latest))} />
          <Detail.Metadata.Label title="Low Alch" text={formatGp(item.lowalch)} />
          <Detail.Metadata.TagList title="Membership">
            <Detail.Metadata.TagList.Item
              text={item.members ? "Members" : "Free-to-play"}
              color={item.members ? Color.Yellow : Color.SecondaryText}
            />
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ItemActionSections item={item} price={price} />
          <Action
            title="Refresh Prices"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={prices.refresh}
          />
        </ActionPanel>
      }
    />
  );
}

export function ItemActionSections({ item, price, first }: { item: Item; price?: LatestPrice; first?: ReactNode }) {
  return (
    <>
      <ActionPanel.Section>
        {first}
        <Action.OpenInBrowser icon={Icon.Globe} title="Open on Wiki" url={itemWikiUrl(item)} />
        <Action.OpenInBrowser
          icon={Icon.Globe}
          title="Open on Prices Site"
          url={itemPricesUrl(item)}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {price?.high != null && (
          <Action.CopyToClipboard
            icon={Icon.Clipboard}
            title="Copy Buy Price"
            content={String(price.high)}
            shortcut={commandShortcut("b")}
          />
        )}
        {price?.low != null && (
          <Action.CopyToClipboard
            icon={Icon.Clipboard}
            title="Copy Sell Price"
            content={String(price.low)}
            shortcut={commandShortcut("b", true)}
          />
        )}
        <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Item ID" content={String(item.id)} />
      </ActionPanel.Section>
    </>
  );
}

function coloredGp(value: number | null) {
  return value == null ? "—" : { value: formatGpSigned(value), color: value >= 0 ? Color.Green : Color.Red };
}

function midPrice(point: TimeseriesPoint): number | null {
  return average(point.avgHighPrice, point.avgLowPrice);
}

function average(a: number | null, b: number | null): number | null {
  return a != null && b != null ? Math.round((a + b) / 2) : (a ?? b);
}

function pointNear(points: TimeseriesPoint[], target: number): TimeseriesPoint | undefined {
  const distance = (p: TimeseriesPoint) => Math.abs(p.timestamp - target);
  const closest = points.reduce<TimeseriesPoint | undefined>(
    (best, p) => (!best || distance(p) < distance(best) ? p : best),
    undefined,
  );
  return closest && distance(closest) <= 2 * DAY ? closest : undefined;
}
