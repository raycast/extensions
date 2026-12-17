import type { Timeframe } from "./timeframe";
import { windows } from "./timeframe";

/** `candle` is when the candle a price was read from started. */
export type Quote = { time: number; value: number; candle?: number };
type Bucket = { first: Quote; low: Quote; high: Quote; last: Quote };

const changeFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  signDisplay: "exceptZero",
  useGrouping: false,
});
const STALE_MS = 5000;

export class PriceSeries {
  private readonly window;
  constructor(timeframe: Timeframe = "1m") {
    this.window = windows[timeframe];
  }
  private readonly buckets: Bucket[] = [];

  private history: Quote[] = [];

  backfill(ticks: Quote[]) {
    this.history = ticks.slice().sort((a, b) => a.time - b.time);
  }

  add(time: number, value: number) {
    const bucket = this.buckets.at(-1);
    const tick = { time, value };
    const { span, step } = this.window;
    // Keep extremes even when the UI skips intermediate frames.
    if (
      !bucket ||
      Math.floor(time / step) > Math.floor(bucket.last.time / step)
    ) {
      this.buckets.push({ first: tick, high: tick, last: tick, low: tick });
      while (this.buckets.length > span / step + 1) {
        this.buckets.shift();
      }
    } else if (time > bucket.last.time) {
      bucket.last = tick;
      if (value < bucket.low.value) {
        bucket.low = tick;
      }
      if (value > bucket.high.value) {
        bucket.high = tick;
      }
    }
  }

  chart(now: number) {
    const latest = this.buckets.at(-1)?.last;
    const points: { time: number; value: number | null }[] = [];
    const { span, step } = this.window;
    function append(tick: Quote) {
      const previous = points.at(-1);
      if (tick.time >= now - span && tick.time !== previous?.time) {
        if (
          previous &&
          tick.time - previous.time > Math.max(STALE_MS, step * 2)
        ) {
          points.push({ time: previous.time + 1, value: null });
        }
        points.push({ time: tick.time, value: tick.value });
      }
    }
    const firstLive = this.buckets[0]?.first.time ?? Number.POSITIVE_INFINITY;
    for (const tick of this.history) {
      // A candle's prices have guessed times, so they leave the window together.
      if (tick.time < firstLive && (tick.candle ?? tick.time) >= now - span) {
        append(tick);
      }
    }
    for (const { first, low, high, last } of this.buckets) {
      const ticks =
        low.time < high.time
          ? [first, low, high, last]
          : [first, high, low, last];
      for (const tick of ticks) {
        append(tick);
      }
    }
    const baseline = points[0]?.value;
    const delta =
      latest && baseline && points.length > 1
        ? ((latest.value - baseline) / Math.abs(baseline)) * 100
        : undefined;
    return {
      change:
        delta === undefined || !Number.isFinite(delta)
          ? undefined
          : `${changeFormat.format(delta)}%`,
      end: now,
      // A feed may tick as slowly as the staleness limit without missing the window's start.
      partial:
        (points[0]?.time ?? now) > now - span + Math.max(STALE_MS, step * 2),
      points,
      price: latest?.value,
      stale: latest !== undefined && now - latest.time > STALE_MS,
      start: now - span,
      updatedAt: latest?.time,
    };
  }
}
