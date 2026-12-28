import { List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import dayjs from "dayjs";
import { useEffect } from "react";
import { channelLabel, formatPrice } from "./chartLabels";
import { loadPriceRanges } from "./priceRanges";
import type { LiveQuote } from "./useLivePrices";

export function PriceDetail({
  quote,
  symbol,
}: {
  quote: LiveQuote;
  symbol: string;
}) {
  const values = quote.points.flatMap((point) =>
    typeof point.value === "number" ? [point.value] : [],
  );
  // The pane labels a failed refresh itself, so skip the default toast.
  const { data, isLoading, error, revalidate } = useCachedPromise(
    loadPriceRanges,
    [symbol],
    { onError: () => undefined },
  );
  useEffect(() => {
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const pending = isLoading ? "Loading…" : "Unavailable";
  const { Metadata } = List.Item.Detail;
  return (
    <List.Item.Detail
      metadata={
        <Metadata>
          <Metadata.Label text={symbol} title="Symbol" />
          <Metadata.Label
            text={
              quote.price === undefined ? "—" : formatPrice.format(quote.price)
            }
            title="Price"
          />
          <Metadata.Label
            text={
              quote.updatedAt === undefined
                ? "—"
                : dayjs(quote.updatedAt).format("HH:mm:ss.SSS")
            }
            title="Updated"
          />
          <Metadata.Separator />
          <Metadata.Label
            text={quote.partial ? "Partial" : (quote.change ?? "—")}
            title="Change · 1m"
          />
          <Metadata.Label
            text={
              values.length > 0
                ? formatRange(Math.max(...values), Math.min(...values))
                : "—"
            }
            title="1m · High / Low"
          />
          <Metadata.Separator />
          {error && data ? (
            <Metadata.Label text="Refresh failed" title="Ranges stale" />
          ) : undefined}
          {(["1d", "7d", "1M"] as const).map((period) => {
            const range = data?.[period];
            return (
              <Metadata.Label
                key={period}
                text={
                  range
                    ? formatRange(
                        Math.max(range.high, ...values),
                        Math.min(range.low, ...values),
                      )
                    : pending
                }
                title={`${period} · High / Low`}
              />
            );
          })}
          <Metadata.Separator />
          <Metadata.Label
            text={quote.channel ? channelLabel[quote.channel] : "—"}
            title="Channel"
          />
          <Metadata.Label text={String(quote.id)} title="Feed ID" />
        </Metadata>
      }
    />
  );
}

function formatRange(high: number, low: number) {
  return `${formatPrice.format(high)}  /  ${formatPrice.format(low)}`;
}
