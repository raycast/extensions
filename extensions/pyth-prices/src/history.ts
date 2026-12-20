import { DEFAULT_METADATA_SERVICE_URL } from "@pythnetwork/pyth-lazer-sdk";
import { z } from "zod";
import { scalePrice } from "./latestPrices";
import type { Quote } from "./priceSeries";
import { pythFetch } from "./pythFetch";
import type { Timeframe } from "./timeframe";
import { minute, windows } from "./timeframe";
import type { Feed } from "./watchlistStore";

const RowSchema = z.object({
  exponent: z.int(),
  feed_update_timestamp: z.int().nullish(),
  price: z.number(),
  price_feed_id: z.int(),
  publish_time: z.int(),
});

export async function loadHistory(
  ids: number[],
  now: number,
  signal: AbortSignal,
) {
  const from = now - minute;
  // A minute of 1 Hz rows for MAX_FEEDS feeds fits in one page, including both endpoints.
  const url = new URL(
    "/v1/fixed_rate@1000ms/price/range",
    DEFAULT_METADATA_SERVICE_URL,
  );
  for (const id of ids) {
    url.searchParams.append("ids", String(id));
  }
  url.searchParams.set("start_timestamp", String(from * 1000));
  url.searchParams.set("end_timestamp", String(now * 1000));
  url.searchParams.set("limit", "1000");
  const page = await pythFetch(
    url.toString(),
    z.object({ data: z.array(z.unknown()) }),
    AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  );
  const ticks: (Quote & { id: number })[] = [];
  for (const row of page?.data ?? []) {
    const result = RowSchema.safeParse(row);
    if (result.success) {
      const {
        price_feed_id: id,
        price,
        exponent,
        publish_time,
        feed_update_timestamp,
      } = result.data;
      const time = (feed_update_timestamp ?? publish_time) / 1000;
      const value = scalePrice(price, exponent);
      if (
        ids.includes(id) &&
        time >= from &&
        time <= now &&
        publish_time <= now * 1000 &&
        Number.isFinite(value)
      ) {
        ticks.push({ id, time, value });
      }
    }
  }
  return ticks;
}

const Candles = z
  .object({
    c: z.array(z.number()),
    h: z.array(z.number()),
    l: z.array(z.number()),
    o: z.array(z.number()),
    s: z.literal("ok"),
    t: z.array(z.int()),
  })
  .refine(({ c, h, l, o, t }) =>
    [c, h, l, o].every((column) => column.length === t.length),
  );

/** Split-adjusted candles that start within `from` and `to`, all in Unix seconds. */
export async function loadCandles(
  symbol: string,
  from: number,
  to: number,
  resolution: number,
  signal: AbortSignal,
) {
  const url = new URL(
    "/v1/fixed_rate@1000ms/history",
    DEFAULT_METADATA_SERVICE_URL,
  );
  url.search = new URLSearchParams({
    from: String(Math.floor(from)),
    resolution: String(resolution),
    split_adjusted: "true",
    symbol,
    to: String(Math.floor(to)),
  }).toString();
  const bars = await pythFetch(url.toString(), Candles, signal);
  if (!bars) {
    return [];
  }
  return bars.t.flatMap((time, index) => {
    const [close, high, low, open] = [
      bars.c[index],
      bars.h[index],
      bars.l[index],
      bars.o[index],
    ];
    return close === undefined ||
      high === undefined ||
      low === undefined ||
      open === undefined ||
      time < from ||
      time > to
      ? []
      : [{ close, high, low, open, time }];
  });
}

export function chartHistory(
  timeframe: Timeframe,
  feeds: Feed[],
): typeof loadHistory {
  return async (ids, now, signal) => {
    const { span, step } = windows[timeframe];
    // A missing slice or denied symbol shouldn't discard the other charts.
    const requests =
      step < minute
        ? Array.from({ length: span / minute }, (_, index) =>
            loadHistory(ids, now - index * minute, signal),
          )
        : feeds
            .filter((feed) => ids.includes(feed.pyth_lazer_id))
            .map(async ({ pyth_lazer_id: id, symbol }) => {
              const candles = await loadCandles(
                symbol,
                (now - span) / 1000,
                now / 1000,
                step / minute,
                AbortSignal.any([signal, AbortSignal.timeout(5000)]),
              );
              return candles.flatMap(({ open, high, low, close, time }) => {
                const start = time * 1000;
                const quarter = Math.min(step, now - start) / 4;
                // The usual guess at the order in a candle, since it doesn't record one.
                const path =
                  close >= open
                    ? [open, low, high, close]
                    : [open, high, low, close];
                return path.map((value, index) => ({
                  candle: start,
                  id,
                  time: start + index * quarter,
                  value,
                }));
              });
            });
    const results = await Promise.allSettled(requests);
    return results.flatMap((result) =>
      result.status === "fulfilled" ? result.value : [],
    );
  };
}
