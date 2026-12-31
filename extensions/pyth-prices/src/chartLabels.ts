import type { Widget } from "@raycast/api";
import { Color } from "@raycast/api";
import { streamingHint } from "./consts";
import type { Rate } from "./latestPrices";
import { POLL_MS } from "./latestPrices";
import type { PriceSeries } from "./priceSeries";
import { displaySymbol } from "./searchFeeds";
import type { Timeframe } from "./timeframe";

type Quote = {
  channel: Rate | undefined;
  pending: boolean;
  closed?: boolean | undefined;
  issue?: string | undefined;
} & Partial<ReturnType<PriceSeries["chart"]>>;
export const channelLabel: Record<Rate, string> = {
  "fixed_rate@50ms": "50ms",
  "fixed_rate@200ms": "200ms",
  "fixed_rate@1000ms": "1s",
  polled: `Every ${POLL_MS / 1000}s`,
  real_time: "Real-time",
};
export const formatPrice = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 8,
});

export function chartLabels(
  symbol: string,
  { channel, closed, pending, price, change, stale, issue, partial }: Quote,
  timeframe?: Timeframe,
) {
  const title = displaySymbol(symbol).replace(/\/USD$/, "");
  const accessories: Widget.Accessory[] = [];
  let color = Color.SecondaryText;
  if (pending) {
    accessories.push({ text: "Connecting…" });
  } else if (!channel) {
    accessories.push({ text: issue ?? "No access" });
  } else if (price === undefined) {
    accessories.push({ text: "Waiting…" });
  } else {
    const prefix = symbol.endsWith("/USD") ? "$" : "";
    accessories.push({
      text: prefix + formatPrice.format(price),
      tooltip:
        channel === "polled"
          ? `${symbol} · ${channelLabel[channel]}. ${streamingHint}`
          : `${symbol} · ${channelLabel[channel]}`,
    });
    if (stale && closed) {
      accessories.push({
        text: "Closed",
        tooltip: "The market is closed. This is its last price",
      });
    } else if (stale) {
      accessories.push({
        text: { color: Color.Orange, value: "Stale" },
        tooltip: "Last price is over 5 seconds old",
      });
    } else if (partial) {
      accessories.push({
        text: "Partial",
        tooltip: "Waiting for a full chart window before showing change",
      });
    } else if (change) {
      if (change.startsWith("+")) {
        color = Color.Green;
      } else if (change.startsWith("-")) {
        color = Color.Red;
      }
      accessories.push({
        text: { color, value: change },
        tooltip: `Change since the start of this chart, up to ${timeframe ?? "1m"}`,
      });
    }
  }
  return {
    accessories,
    color,
    title: timeframe ? `${title} · ${timeframe}` : title,
  };
}
