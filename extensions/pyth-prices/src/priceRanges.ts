import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import { loadCandles } from "./history";

dayjs.extend(utc);

export async function loadPriceRanges(symbol: string, now = Date.now()) {
  const end = dayjs.utc(now);
  const day = end.subtract(1, "day").unix();
  const month = end.subtract(1, "month").unix();
  const signal = AbortSignal.timeout(10_000);
  // A month of five-minute candles is over 8,000 rows, so the longer ranges use hourly ones.
  const [recent, hourly] = await Promise.all([
    loadCandles(symbol, day, end.unix(), 5, signal),
    loadCandles(symbol, month, end.unix(), 60, signal),
  ]);

  function range(candles: typeof recent, start: number) {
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
    "1d": range(recent, day),
    "1M": range(hourly, month),
    "7d": range(hourly, end.subtract(7, "day").unix()),
  };
}
