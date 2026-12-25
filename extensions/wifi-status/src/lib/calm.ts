/**
 * Calm numbers and charts for the live view: the monitor measures every ~2 s, but what
 * you see must not twitch.
 *
 * - Numbers: a running median over the last 5 samples (`smoothReadings`), rounded sensibly (`roundMs`).
 * - Tones: a reading changes color only after the new tone held for 3 samples in a row (`Debouncer`).
 * - Chart scales: fixed per metric; widened at once when a value doesn't fit, narrowed back only after the
 *   values fit the smaller scale for a minute (`ScaleTracker`).
 * - Chart images: rebuilt at most every 10 s, and only when the line moved by a pixel or more; in between the
 *   previous image URL is kept so Raycast doesn't reload it (`createChartCache`, `quantizeLine`).
 */
import { causeValue, reasonText, type Activity, type ActivityInput } from "./activities";
import type { ChartWriter, HistoryPoint, MetricId } from "./model";
import { dnsTone, internetTones, routerTones, wifiTones } from "./thresholds";
import type { Readings, StableKey, Tone } from "./types";

// ---- Median ------------------------------------------------------------------------------------------------

/** The median of the numbers given (nulls and non-finite values skipped); null when there are none. */
export function median(values: (number | null | undefined)[]): number | null {
  const nums = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

export const MEDIAN_WINDOW = 5;

/** For each point, the median of it and up to `n - 1` points before it (a chart's calm line). */
export function runningMedian(values: (number | null)[], n = MEDIAN_WINDOW): (number | null)[] {
  return values.map((v, i) => (v === null ? null : median(values.slice(Math.max(0, i - n + 1), i + 1))));
}

/** Milliseconds as shown: whole from 10, one decimal below. */
export function roundMs(v: number): number {
  return Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
}

/**
 * The latest readings with their jumpy numbers replaced by the median of the last `n` samples: ping and
 * jitter (router and internet), the DNS lookup, signal, noise and link rate. Loss, answers and everything
 * else stay as measured in the latest sample ("No answer" is never hidden by older answers).
 */
export function smoothReadings(window: Readings[], n = MEDIAN_WINDOW): Readings | null {
  const latest = window.at(-1);
  if (!latest) return null;
  const recent = window.slice(-n);
  const pick = <T>(f: (r: Readings) => T) => recent.map(f);
  const out: Readings = structuredClone(latest);
  delete out.stable;
  const msr = (v: number | null) => (v === null ? null : roundMs(v));
  if (out.router && out.router.received > 0) {
    out.router.avg = msr(median(pick((r) => (r.router?.received ? r.router.avg : null))));
    out.router.min = msr(median(pick((r) => (r.router?.received ? r.router.min : null))));
    out.router.max = msr(median(pick((r) => (r.router?.received ? r.router.max : null))));
    out.router.jitter = msr(median(pick((r) => (r.router?.received ? r.router.jitter : null))));
  }
  if (out.internet && out.internet.received > 0) {
    out.internet.avg = msr(median(pick((r) => (r.internet?.received ? r.internet.avg : null))));
    out.internet.min = msr(median(pick((r) => (r.internet?.received ? r.internet.min : null))));
    out.internet.max = msr(median(pick((r) => (r.internet?.received ? r.internet.max : null))));
    out.internet.jitter = msr(median(pick((r) => (r.internet?.received ? r.internet.jitter : null))));
  }
  if (out.dns && !out.dns.failed && out.dns.lookupMs !== null)
    out.dns.lookupMs = msr(median(pick((r) => (r.dns && !r.dns.failed ? r.dns.lookupMs : null))));
  if (out.wifi && out.wifi.rssi !== null) {
    const rssi = median(pick((r) => r.wifi?.rssi ?? null));
    out.wifi.rssi = rssi === null ? null : Math.round(rssi);
    // Noise as reported (an invalid 0 stays invalid); only real noise values are averaged.
    if (out.wifi.noise !== null && out.wifi.noise < 0) {
      const noise = median(pick((r) => (r.wifi?.noise !== null && r.wifi!.noise! < 0 ? r.wifi!.noise : null)));
      out.wifi.noise = noise === null ? null : Math.round(noise);
    }
    if (out.wifi.txRate !== null) {
      const rate = median(pick((r) => r.wifi?.txRate ?? null));
      out.wifi.txRate = rate === null ? null : Math.round(rate);
    }
  }
  return out;
}

// ---- Debounced tones -----------------------------------------------------------------------------------------

export type HeldTone = Tone | "info";

/** Values that are adopted at once in both directions: nothing measured has no color to hold. */
const IMMEDIATE = new Set(["grey", "unknown"]);

const DEBOUNCE_SAMPLES = 3;

interface Slot {
  shown: string;
  pending: string | null;
  count: number;
}

/**
 * Holds each reading's tone until `n` samples in a row disagreed with it (then the latest is shown), so one
 * spike never flips green to orange (or back), and a reading hovering between two other tones still moves. "Not measured" (grey) switches at once in both directions: the first reading
 * shows its tone right away, and a reading that stops is never shown with an old color.
 */
export class Debouncer {
  private slots = new Map<string, Slot>();
  constructor(private readonly n = DEBOUNCE_SAMPLES) {}

  next<T extends string>(key: string, raw: T): T {
    const s = this.slots.get(key);
    if (!s || IMMEDIATE.has(s.shown) || IMMEDIATE.has(raw)) {
      this.slots.set(key, { shown: raw, pending: null, count: 0 });
      return raw;
    }
    if (raw === s.shown) {
      s.pending = null;
      s.count = 0;
      return s.shown as T;
    }
    // Every sample that disagrees with the shown tone counts, whatever its tone (orange, red, orange, … must
    // never hold green forever); after n in a row the latest one is shown.
    s.count++;
    s.pending = raw;
    if (s.count >= this.n) {
      s.shown = raw;
      s.pending = null;
      s.count = 0;
    }
    return s.shown as T;
  }

  reset() {
    this.slots.clear();
  }
}

/**
 * The activity verdicts held like tones: a verdict changes only after the new one was computed 3 samples in a
 * row. While held, the activity keeps its verdict and cause, but its number and words come from the current
 * readings, so the headline, the reason and the rows always show the same value.
 */
export class ActivityHold {
  private debouncer = new Debouncer();
  private last = new Map<string, Activity>();

  apply(list: Activity[], input?: ActivityInput): Activity[] {
    return list.map((a) => {
      const held = this.debouncer.next(a.id, a.verdict);
      if (held === a.verdict) {
        this.last.set(`${a.id}|${held}`, a);
        return a;
      }
      const old = this.last.get(`${a.id}|${held}`);
      if (!old) return a;
      if (!input || !old.cause) return old;
      const value = causeValue(old.cause, input);
      // The held cause has no reading any more (a new network, no speed test): show what is measured now.
      if (value === null && old.cause !== "grade") return a;
      return { ...old, value, reason: reasonText(old.id, old.cause, input) };
    });
  }

  reset() {
    this.debouncer.reset();
    this.last.clear();
  }
}

/** The tones of the debounced readings, as measured on these readings (no held tones). */
function rawTones(r: Readings): Record<StableKey, HeldTone> {
  const bare = { ...r, stable: undefined };
  const w = wifiTones(bare);
  const router = routerTones(bare);
  const internet = internetTones(bare);
  return {
    rssi: w.rssi,
    noise: w.noise,
    snr: w.snr,
    linkRate: w.linkRate ?? "info",
    routerPing: router.ping,
    routerJitter: router.jitter,
    routerLoss: router.loss,
    internetPing: internet.ping,
    internetJitter: internet.jitter,
    internetLoss: internet.loss,
    dns: dnsTone(bare),
  };
}

/** Feeds this sample's tones to the debouncer and returns the readings with the held tones attached. */
export function withStableTones(r: Readings, debouncer: Debouncer): Readings {
  const raw = rawTones(r);
  const stable: Partial<Record<StableKey, HeldTone>> = {};
  for (const key of Object.keys(raw) as StableKey[]) stable[key] = debouncer.next(key, raw[key]);
  return { ...r, stable };
}

// ---- Chart scales ----------------------------------------------------------------------------------------------

/** A chart's scale key: one metric, or the Overview's combined latency and traffic graphs. */
export type ScaleKey = MetricId | "latency" | "traffic";

/**
 * Fixed y-scales per metric, smallest first (latency 0-100 ms, signal −90 to −30 dBm, DNS 0-200 ms,
 * loss 0-10 %). A scale is widened to the next one only when a value doesn't fit.
 */
export const SCALES: Record<ScaleKey, [number, number][]> = {
  latency: [
    [0, 100],
    [0, 250],
    [0, 500],
    [0, 1000],
    [0, 5000],
  ],
  traffic: [
    [0, 1],
    [0, 10],
    [0, 100],
    [0, 1000],
    [0, 10000],
  ],
  trafficIn: [
    [0, 1],
    [0, 10],
    [0, 100],
    [0, 1000],
    [0, 10000],
  ],
  trafficOut: [
    [0, 1],
    [0, 10],
    [0, 100],
    [0, 1000],
    [0, 10000],
  ],
  rssi: [
    [-90, -30],
    [-100, -20],
  ],
  noise: [
    [-100, -70],
    [-110, -50],
  ],
  snr: [
    [0, 60],
    [0, 90],
  ],
  linkRate: [
    [0, 1200],
    [0, 2400],
    [0, 6000],
  ],
  routerPing: [
    [0, 100],
    [0, 250],
    [0, 500],
    [0, 1000],
    [0, 5000],
  ],
  internetPing: [
    [0, 100],
    [0, 250],
    [0, 500],
    [0, 1000],
    [0, 5000],
  ],
  routerJitter: [
    [0, 50],
    [0, 100],
    [0, 250],
    [0, 1000],
  ],
  internetJitter: [
    [0, 50],
    [0, 100],
    [0, 250],
    [0, 1000],
  ],
  routerLoss: [
    [0, 10],
    [0, 25],
    [0, 50],
    [0, 100],
  ],
  internetLoss: [
    [0, 10],
    [0, 25],
    [0, 50],
    [0, 100],
  ],
  dnsLookup: [
    [0, 200],
    [0, 500],
    [0, 1000],
    [0, 2000],
    [0, 5000],
  ],
  openConnections: [
    [0, 500],
    [0, 1000],
    [0, 2500],
    [0, 10000],
  ],
  halfClosed: [
    [0, 500],
    [0, 1000],
    [0, 2500],
    [0, 10000],
  ],
};

const SHRINK_AFTER_MS = 60_000;

/** The smallest scale step that holds every value (the largest when none does). */
export function fittingStep(steps: [number, number][], values: (number | null)[]): number {
  const nums = values.filter((v): v is number => v !== null && Number.isFinite(v));
  for (let i = 0; i < steps.length; i++) {
    const [lo, hi] = steps[i];
    if (nums.every((v) => v >= lo && v <= hi)) return i;
  }
  return steps.length - 1;
}

interface ScaleSlot {
  step: number;
  /** Since when a smaller step has held every value (null: it doesn't). */
  fitsSince: number | null;
}

/**
 * The y-scale per metric with hysteresis: widened the moment a value leaves the scale, narrowed back only after
 * the values have stayed inside the smaller scale for `SHRINK_AFTER_MS`. Never auto-fitted to the data.
 */
export class ScaleTracker {
  private slots = new Map<ScaleKey, ScaleSlot>();
  constructor(private readonly shrinkAfterMs = SHRINK_AFTER_MS) {}

  scale(metric: ScaleKey, values: (number | null)[], now: number): [number, number] {
    const steps = SCALES[metric];
    const need = fittingStep(steps, values);
    const s = this.slots.get(metric);
    if (!s) {
      this.slots.set(metric, { step: need, fitsSince: null });
      return steps[need];
    }
    if (need > s.step) {
      s.step = need;
      s.fitsSince = null;
    } else if (need < s.step) {
      if (s.fitsSince === null) s.fitsSince = now;
      else if (now - s.fitsSince >= this.shrinkAfterMs) {
        s.step = need;
        s.fitsSince = null;
      }
    } else s.fitsSince = null;
    return steps[s.step];
  }

  /** Every metric's current scale, for the model. */
  all(history: HistoryPoint[], now: number, metrics: MetricId[]): Partial<Record<ScaleKey, [number, number]>> {
    const out: Partial<Record<ScaleKey, [number, number]>> = {};
    const line = (m: MetricId) => runningMedian(history.map((h) => h.values[m] ?? null));
    for (const m of metrics) out[m] = this.scale(m, line(m), now);
    // The Overview's graphs: one scale for router, internet and DNS together, one for traffic in and out.
    out.latency = this.scale("latency", [...line("routerPing"), ...line("internetPing"), ...line("dnsLookup")], now);
    out.traffic = this.scale("traffic", [...line("trafficIn"), ...line("trafficOut")], now);
    return out;
  }

  reset() {
    this.slots.clear();
  }
}

// ---- Chart reuse ------------------------------------------------------------------------------------------------

/**
 * The line as it lands on the pixel grid: one "x,y" per point (gaps as "_"). Two lines with the same key
 * look the same, so the image needn't be rebuilt.
 */
export function quantizeLine(values: (number | null)[], range: [number, number], width: number, height: number) {
  const [lo, hi] = range;
  const n = values.length;
  return values
    .map((v, i) => {
      if (v === null || !Number.isFinite(v)) return "_";
      const x = Math.round(n <= 1 ? width : (i / (n - 1)) * width);
      const y = Math.round(height - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo || 1)) * height);
      return `${x},${y}`;
    })
    .join(" ");
}

/** What decides whether a chart needs a new image: `coarse` changes (scale, problem state) rebuild at once,
 * `fine` changes (the line, a number) at most every `MIN_REBUILD_MS`. */
export interface ChartKeys {
  coarse: string;
  fine: string;
}

const MIN_REBUILD_MS = 10_000;
/** Reused files are touched now and then, so the support folder's pruning never deletes an image in use. */
const TOUCH_MS = 60_000;

interface CacheEntry extends ChartKeys {
  url: string;
  svg: string;
  at: number;
  touched: number;
}

/**
 * A chart writer that keeps the previous image URL while nothing changed visibly, and between rebuilds (at most
 * one every 10 s per chart). Without keys the SVG itself is the fine key.
 */
export function createChartCache(
  write: ChartWriter,
  now: () => number = Date.now,
  opts: { minRebuildMs?: number; touchMs?: number } = {},
): ChartWriter & { entries: () => number } {
  const minMs = opts.minRebuildMs ?? MIN_REBUILD_MS;
  const touchMs = opts.touchMs ?? TOUCH_MS;
  const entries = new Map<string, CacheEntry>();
  const writer = (name: string, svg: string, keys?: ChartKeys) => {
    const k = keys ?? { coarse: "", fine: svg };
    const t = now();
    const e = entries.get(name);
    if (e && e.coarse === k.coarse && (e.fine === k.fine || t - e.at < minMs)) {
      if (t - e.touched >= touchMs) {
        write(name, e.svg);
        e.touched = t;
      }
      return e.url;
    }
    const url = write(name, svg);
    entries.set(name, { ...k, url, svg, at: t, touched: t });
    return url;
  };
  return Object.assign(writer, { entries: () => entries.size });
}

/**
 * Holds a set of displayed numbers like the Overview's images: a new set at most every `minMs`, at once when the
 * look changes (`coarse`) or a value changes kind ("6.2 ms" → "No answer"). The list rows, the Overview and the
 * panes' facts read the one held set, so they always show the same numbers.
 */
export function createNumberHold(now: () => number = Date.now, minMs = MIN_REBUILD_MS) {
  let held: { values: Record<string, string>; coarse: string; at: number } | null = null;
  const kind = (v: Record<string, string>) =>
    JSON.stringify(Object.entries(v).map(([k, x]) => [k, /\d/.test(x) ? "n" : x]));
  return <T extends Record<string, string>>(live: T, coarse: string): T => {
    const t = now();
    const same = held !== null && JSON.stringify(held.values) === JSON.stringify(live);
    if (!held || held.coarse !== coarse || kind(held.values) !== kind(live) || (!same && t - held.at >= minMs))
      held = { values: { ...live }, coarse, at: t };
    return held.values as T;
  };
}
