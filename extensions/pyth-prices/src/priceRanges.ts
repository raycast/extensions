import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import { loadCandles } from "./history";

dayjs.extend(utc);

export async function loadPriceRanges(symbol: string, now = Date.now()) {
  const end = dayjs.utc(now);
  const month = end.subtract(1, "month").unix();
  const candles = await loadCandles(
    symbol,
    month,
    end.unix(),
    5,
    AbortSignal.timeout(10_000),
  );

  function range(start: number) {
    let high = Number.NEGATIVE_INFINITY;
    let low = Number.POSITIVE_INFINITY;
    for (const candle of candles) {
      if (candle.time >= start && candle.high >= candle.low) {
        high = Math.max(high, candle.high);
        low = Math.min(low, candle.low);
      }
    }
    return high >= low ? { high, low } : undefined;
  }
  return {
    "1d": range(end.subtract(1, "day").unix()),
    "1M": range(month),
    "7d": range(end.subtract(7, "day").unix()),
  };
}
