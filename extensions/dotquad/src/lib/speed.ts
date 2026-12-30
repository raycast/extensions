/**
 * The speed test's method, as on dotquad.app and in Dotquad's apps and command line: a ramp of
 * growing files, then several transfers at once for 8 seconds, with round trips measured all the
 * while. Keep the numbers in step with them. `speed-line.ts` moves the data.
 *
 * Two differences, both measured against `dotquad speed` and curl. Node hands data over in bunches,
 * so single 250 ms slices swing widely and the 90th percentile read up to 25% high: speeds here are
 * over whole seconds, a new one starting every 250 ms. And the steady part ends when the first
 * stream runs out of work, since one slow upload finishing alone once read 4 Mbit/s on a 38 line.
 */

const STEP_MS = 250;
const SLICE_MS = 1000;
/** Fewer slices than this, on a slow line, and the steady part uses its total instead. */
const MIN_SLICES = 4;
const IDLE_PINGS = 20;

export type Way = "download" | "upload";
export type Grade = "good" | "fair" | "poor";

/** Data that moved between two moments on the phase's clock, in ms. */
export interface Span {
  start: number;
  end: number;
  bytes: number;
}

export interface Transfer {
  bytes: number;
  /** The whole request, in ms. */
  ms: number;
  /** Its own rate, without the time to the first byte. */
  mbps: number;
  spans: Span[];
}

/** How the test reaches the server. The tests use a made-up line. */
export interface Line {
  /** One round trip, in ms. */
  ping(): Promise<number>;
  /** Moves `bytes`, telling `moved` as they go. `clock` gives the ms since the phase began. */
  transfer(
    way: Way,
    bytes: number,
    idleMs: number,
    clock: () => number,
    moved: (bytes: number) => void,
  ): Promise<Transfer>;
}

export interface Plan {
  sizes: number[];
  /** The ramp stops at the first size that takes this long on its own. */
  rampMs: number;
  streams: number;
  /** The most data the direction may move. */
  cap: number;
  percentile: number;
  /** How long new transfers keep starting. */
  phaseMs: number;
  /** Gap between round trips under load. */
  pingGapMs: number;
}

export const PLANS: Record<Way, Plan> = {
  download: {
    sizes: [100_000, 1_000_000, 10_000_000, 25_000_000, 100_000_000],
    rampMs: 300,
    streams: 6,
    cap: 1_000_000_000,
    percentile: 90,
    phaseMs: 8000,
    pingGapMs: 250,
  },
  // The upload server takes 10 MB at most.
  upload: {
    sizes: [100_000, 1_000_000, 10_000_000],
    rampMs: 800,
    streams: 4,
    cap: 300_000_000,
    percentile: 50,
    phaseMs: 8000,
    pingGapMs: 250,
  },
};

const sorted = (values: number[]) => [...values].sort((a, b) => a - b);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = sorted(values);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Nearest-rank percentile, `p` from 0 to 100. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const rank = Math.ceil((p / 100) * values.length);
  return sorted(values)[Math.min(Math.max(rank, 1), values.length) - 1];
}

/** Mean difference between consecutive round trips. */
export function jitter(values: number[]): number | null {
  if (values.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
  return sum / (values.length - 1);
}

export const mbps = (bytes: number, ms: number) => (ms > 0 ? (bytes * 8) / ms / 1000 : 0);

/** The speed over each second, a new one every 250 ms, with every span's data spread over its time. */
export function sliceRates(spans: Span[], from: number, to: number): number[] {
  const rates: number[] = [];
  for (let a = from; a + SLICE_MS <= to; a += STEP_MS) {
    const b = a + SLICE_MS;
    let bytes = 0;
    for (const s of spans)
      if (s.end > s.start)
        bytes += (s.bytes * Math.max(Math.min(b, s.end) - Math.max(a, s.start), 0)) / (s.end - s.start);
    rates.push(mbps(bytes, SLICE_MS));
  }
  return rates;
}

/** The steady part's speed: the slices' percentile, or the total on too few slices. */
export function steadyRate(
  spans: Span[],
  from: number,
  /** When the first stream ran out of work, and when the last one finished. */
  busyUntil: number,
  end: number,
  p: number,
): number | null {
  const slices = sliceRates(spans, from, busyUntil);
  if (slices.length >= MIN_SLICES) return percentile(slices, p);
  const bytes = spans.reduce((sum, s) => sum + s.bytes, 0);
  return bytes ? mbps(bytes, end - from) : null;
}

/** The latency added under load: the worse of the two directions, never below 0. */
export function addedUnderLoad(idle: number, download: number | null, upload: number | null): number | null {
  const loaded = [download, upload].filter((v): v is number => v !== null);
  return loaded.length ? Math.max(Math.max(...loaded) - idle, 0) : null;
}

export const gradeAdded = (added: number): Grade => (added < 30 ? "good" : added <= 100 ? "fair" : "poor");

export interface Measured {
  mbps: number;
  bytes: number;
  pings: number[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One direction. `show` gets the speed over the last second, a few times a second. */
export async function phase(
  line: Line,
  way: Way,
  plan: Plan,
  idleMs: number,
  show: (mbps: number) => void = () => {},
): Promise<Measured> {
  const begun = performance.now();
  const clock = () => performance.now() - begun;
  const pings: number[] = [];
  let total = 0;
  let done = false;

  const pinging = (async () => {
    while (!done) {
      await sleep(plan.pingGapMs);
      if (done) return;
      try {
        const ms = await line.ping();
        if (!done) pings.push(ms);
      } catch {
        // A round trip lost under load says no more than a slow one, so it's skipped.
      }
    }
  })();
  let seen = [{ at: 0, total: 0 }];
  const ticker = setInterval(() => {
    const at = clock();
    seen = seen.filter((s) => at - s.at <= 1000);
    if (seen.length) show(mbps(total - seen[0].total, at - seen[0].at));
    seen.push({ at, total });
  }, 250);

  try {
    const measured = await transfers(line, way, plan, idleMs, clock, (n) => (total += n));
    return { ...measured, pings };
  } finally {
    done = true;
    clearInterval(ticker);
    void pinging;
  }
}

async function transfers(
  line: Line,
  way: Way,
  plan: Plan,
  idleMs: number,
  clock: () => number,
  moved: (bytes: number) => void,
): Promise<{ mbps: number; bytes: number }> {
  // The first transfer only warms the connection and the cache, so its rate isn't counted.
  const ramp: number[] = [];
  let bytes = 0;
  let size = plan.sizes[0];
  for (const [i, next] of plan.sizes.entries()) {
    size = next;
    const t = await line.transfer(way, size, idleMs, clock, moved);
    bytes += t.bytes;
    if (i > 0) ramp.push(t.mbps);
    if (t.ms >= plan.rampMs || clock() >= plan.phaseMs) break;
  }

  const start = clock();
  const spans: Span[] = [];
  let busyUntil = Infinity;
  let failed = false;
  const stream = async () => {
    while (!failed && clock() < plan.phaseMs && bytes + size <= plan.cap) {
      // Counted before it starts, so the streams together stay within the cap.
      bytes += size;
      try {
        spans.push(...(await line.transfer(way, size, idleMs, clock, moved)).spans);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
    busyUntil = Math.min(busyUntil, clock());
  };
  await Promise.all(Array.from({ length: plan.streams }, stream));
  const end = clock();
  const rate = steadyRate(spans, start, busyUntil, end, plan.percentile) ?? percentile(ramp, 90) ?? mbps(bytes, end);
  return { mbps: rate, bytes };
}

export interface SpeedResult {
  download_mbps: number;
  upload_mbps: number | null;
  /** Why the upload is missing. */
  upload_error: string | null;
  latency_ms: number;
  jitter_ms: number | null;
  latency_downloading_ms: number | null;
  latency_uploading_ms: number | null;
  latency_added_under_load_ms: number | null;
  under_load_grade: Grade | null;
  data_used_mb: number;
}

export interface Progress {
  step: "latency" | "download" | "upload";
  /** The speed over the last second, while data is moving. */
  live?: number;
  latency?: number;
  download?: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round1OrNull = (n: number | null) => (n === null ? null : round1(n));

export async function measure(
  line: Line,
  onProgress: (p: Progress) => void = () => {},
  plans: Record<Way, Plan> = PLANS,
): Promise<SpeedResult> {
  onProgress({ step: "latency" });
  await line.ping(); // Opens the connection.
  const idle: number[] = [];
  for (let i = 0; i < IDLE_PINGS; i++) idle.push(await line.ping());
  const latency = median(idle)!;

  onProgress({ step: "download", latency });
  const down = await phase(line, "download", plans.download, latency, (live) =>
    onProgress({ step: "download", live, latency }),
  );
  const found = { latency, download: down.mbps };
  onProgress({ step: "upload", ...found });
  let up: Measured | null = null;
  let uploadError: string | null = null;
  // Counted here too, since a failed upload has still used the data it sent.
  let uploaded = 0;
  const counted: Line = {
    ping: () => line.ping(),
    transfer: (way, bytes, idleMs, clock, moved) =>
      line.transfer(way, bytes, idleMs, clock, (n) => {
        uploaded += n;
        moved(n);
      }),
  };
  try {
    up = await phase(counted, "upload", plans.upload, latency, (live) =>
      onProgress({ step: "upload", live, ...found }),
    );
  } catch (e) {
    // The download stands even when the upload can't be measured.
    uploadError = e instanceof Error ? e.message : String(e);
  }

  const loadedDown = median(down.pings);
  const loadedUp = up && median(up.pings);
  const added = addedUnderLoad(latency, loadedDown, loadedUp);
  return {
    download_mbps: round1(down.mbps),
    upload_mbps: up && round1(up.mbps),
    upload_error: uploadError,
    latency_ms: round1(latency),
    jitter_ms: round1OrNull(jitter(idle)),
    latency_downloading_ms: round1OrNull(loadedDown),
    latency_uploading_ms: round1OrNull(loadedUp),
    latency_added_under_load_ms: round1OrNull(added),
    under_load_grade: added === null ? null : gradeAdded(added),
    data_used_mb: Math.round((down.bytes + (up?.bytes ?? uploaded)) / 1e6),
  };
}

/** "8.4 Mbit/s", "412 Mbit/s", "1.24 Gbit/s". */
export function speedText(rate: number): string {
  if (rate >= 1000) return `${(rate / 1000).toFixed(2)} Gbit/s`;
  return `${rate.toFixed(rate >= 100 ? 0 : 1)} Mbit/s`;
}

export const msText = (ms: number) => `${ms.toFixed(ms < 10 ? 1 : 0)} ms`;

export const VERDICTS: Record<Grade, string> = {
  good: "Stays quick when busy",
  fair: "Slows a little when busy",
  poor: "Slows a lot when busy",
};

/** What a poor result means, and the usual fix. */
export const BUSY_FIX =
  "Calls and games may freeze while someone is downloading. In your router's settings, look for Smart Queue, SQM or QoS and turn it on.";
