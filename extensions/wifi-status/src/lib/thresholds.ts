import { networkKey } from "./network";
import type { BufferbloatGrade, MtuReading, PingStats, Readings, SpeedResult, StableKey, Tone } from "./types";

export type { StableKey };

/**
 * Every threshold from the color rules in one place. Each function returns the tone of one value;
 * `null` input (not measured) is grey.
 */

/**
 * Impact rule: a reading is orange or red only when it limits what you do (calls, gaming,
 * streaming, downloads, how fast pages start); otherwise it is neutral information. Sources in docs/claims.md.
 */
export const THRESHOLDS = {
  rssi: { green: -60, red: -67 },
  noise: { green: -90, red: -80 },
  snr: { green: 25, red: 15 },
  /**
   * Link rate: fine at 1.5 times the measured internet download (or 100 Mbps without a speed test); a problem
   * only below the measured download (the Wi-Fi is the bottleneck), or under a quarter of what the band and
   * width allow together with a weak signal. Why 1.5: a Wi-Fi link carries roughly two thirds of its link rate in
   * practice.
   */
  linkRate: { headroom: 1.5, noTestFine: 100, veryLowShare: 0.25 },
  /** The router hop only matters through what passes it: generous, the internet ping carries the impact. */
  routerPing: { green: 20, red: 50 },
  routerJitter: { green: 10, red: 30 },
  /** Gaming feels it from 50 ms and lags from 100 ms; calls are fine well beyond. */
  internetPing: { green: 50, red: 100 },
  /**
   * Calls start to stutter from 30 ms of jitter (Cisco's voice and video target), clearly beyond 50 ms (the top of
   * the 30–50 ms range in Cisco Networking Academy, ENSA Module 9).
   */
  internetJitter: { green: 30, red: 50 },
  loss: { red: 1 },
  /** Each new site waits for the lookup: 100 ms goes unnoticed, 250 ms makes pages start late. */
  dns: { green: 100, red: 250 },
  bufferbloat: { green: 60, red: 200 },
  openConnections: 500,
  halfClosed: 200,
  appConnections: 100,
  crowdedChannel: 6,
} as const;

/**
 * Signal (RSSI): ≥ −60 dBm green (in-house), −60 to −67 orange, below −67 red. −67 dBm is the usual cell edge for
 * voice and video (Cisco); a Mac only starts looking for a better access point below −75 dBm (Apple).
 */
export function rateRssi(dbm: number | null): Tone {
  if (dbm === null) return "grey";
  if (dbm >= THRESHOLDS.rssi.green) return "green";
  if (dbm >= THRESHOLDS.rssi.red) return "orange";
  return "red";
}

/** Noise: ≤ −90 dBm green, −90 to −80 orange, above −80 red (from a Cisco Meraki example, not a published threshold). */
export function rateNoise(dbm: number | null): Tone {
  if (dbm === null) return "grey";
  if (dbm <= THRESHOLDS.noise.green) return "green";
  if (dbm <= THRESHOLDS.noise.red) return "orange";
  return "red";
}

/**
 * Some Macs report noise as 0, a positive number or above the signal: that is no reading. Noise and
 * signal-to-noise are then "unavailable" instead of colored.
 */
export function validNoise(rssi: number | null, noise: number | null): number | null {
  if (noise === null || noise >= 0) return null;
  if (rssi !== null && noise >= rssi) return null;
  return noise;
}

/** Signal-to-noise: ≥ 25 dB green (Cisco Meraki's figure for voice; 20 for data), 15-25 orange, below 15 red. */
export function rateSnr(db: number | null): Tone {
  if (db === null) return "grey";
  if (db >= THRESHOLDS.snr.green) return "green";
  if (db >= THRESHOLDS.snr.red) return "orange";
  return "red";
}

/**
 * The highest link rate the standard and channel width allow with two spatial streams (most Macs), in Mbps.
 * A perfect 2.4 GHz, 20 MHz Wi-Fi 4 link tops out at 144 (72 per stream), so a fixed "200 Mbps" rule would
 * call every 2.4 GHz link slow.
 */
export function expectedLinkRate(phyMode: string | null, width: number | null): number | null {
  // An unknown width is not guessed (judging it as 20 MHz would call a slow 80 MHz link good).
  if (width === null && phyMode !== "802.11a" && phyMode !== "802.11g" && phyMode !== "802.11b") return null;
  const w = width ?? 20;
  const table: Record<string, Record<number, number>> = {
    "802.11n": { 20: 144, 40: 300 },
    "802.11ac": { 20: 173, 40: 400, 80: 867, 160: 1733 },
    "802.11ax": { 20: 287, 40: 574, 80: 1201, 160: 2402 },
    "802.11be": { 20: 344, 40: 688, 80: 1441, 160: 2882, 320: 5765 },
  };
  if (phyMode === "802.11a" || phyMode === "802.11g") return 54;
  if (phyMode === "802.11b") return 11;
  return phyMode ? (table[phyMode]?.[w] ?? null) : null;
}

/**
 * The internet download this network delivered in its last speed test (within 30 days: a plan's speed rarely
 * changes), or null without one. Same network = same salted network key.
 */
export function networkDownload(
  r: Pick<Readings, "at" | "lastSpeedTest" | "cachedKey" | "gatewayMac" | "route" | "names" | "wifi">,
): number | null {
  const s: SpeedResult | null = r.lastSpeedTest;
  if (!s || s.downloadMbps === null) return null;
  // The same 30 days as diagnose.ts's networkSpeedTest (which can't be imported here: cycle).
  if (r.at - s.at > 30 * 24 * 60 * 60 * 1000 || s.at > r.at + 60_000) return null;
  const key = r.cachedKey ?? networkKey(r);
  return key && s.networkKey === key ? s.downloadMbps : null;
}

/**
 * Link rate by impact. Undefined = information (no color): the link is neither clearly fine nor a limit.
 * - Fine (green) at 1.5 times the last measured internet download on this network, or, without a speed test,
 *   from 100 Mbps. A Wi-Fi link carries roughly two thirds of its link rate in practice, hence 1.5 times.
 * - A problem (orange) when it is below the measured internet download (the Wi-Fi is the bottleneck), or under
 *   a quarter of what the band and width allow together with a weak signal (orange or red).
 */
export function rateLinkRate(
  mbps: number | null,
  phyMode: string | null = null,
  width: number | null = null,
  ctx: { internetDown?: number | null; rssiTone?: Tone } = {},
): Tone | undefined {
  if (mbps === null) return "grey";
  const down = ctx.internetDown ?? null;
  const t = THRESHOLDS.linkRate;
  if (down !== null && mbps < down) return "orange";
  const max = expectedLinkRate(phyMode, width);
  const weak = ctx.rssiTone === "orange" || ctx.rssiTone === "red";
  if (max !== null && weak && mbps < max * t.veryLowShare) return "orange";
  if (down !== null ? mbps >= down * t.headroom : mbps >= t.noTestFine) return "green";
  return undefined;
}

/** Lower-is-better metric: below `green` is green, up to and including `red` orange, above red. */
function lowerIsBetter(value: number | null, green: number, red: number): Tone {
  if (value === null) return "grey";
  if (value < green) return "green";
  if (value <= red) return "orange";
  return "red";
}

export const rateRouterPing = (ms: number | null) =>
  lowerIsBetter(ms, THRESHOLDS.routerPing.green, THRESHOLDS.routerPing.red);
export const rateRouterJitter = (ms: number | null) =>
  lowerIsBetter(ms, THRESHOLDS.routerJitter.green, THRESHOLDS.routerJitter.red);
export const rateInternetPing = (ms: number | null) =>
  lowerIsBetter(ms, THRESHOLDS.internetPing.green, THRESHOLDS.internetPing.red);
export const rateInternetJitter = (ms: number | null) =>
  lowerIsBetter(ms, THRESHOLDS.internetJitter.green, THRESHOLDS.internetJitter.red);

/**
 * Packet loss: 0 % green, up to 1 % orange, above 1 % red (Cisco voice targets). With 10 pings one lost
 * packet is already 10 %, so red needs at least two lost packets; a single lost packet is orange.
 */
export function rateLoss(pct: number | null, lost = Infinity): Tone {
  if (pct === null) return "grey";
  if (pct === 0) return "green";
  if (pct <= THRESHOLDS.loss.red || lost < 2) return "orange";
  return "red";
}

/** DNS lookup: below 100 ms green, 100-250 orange, above 250 or failed red. */
export function rateDns(ms: number | null, failed: boolean): Tone {
  if (failed) return "red";
  return lowerIsBetter(ms, THRESHOLDS.dns.green, THRESHOLDS.dns.red);
}

/**
 * Bufferbloat grade by impact: A+, A and B (under 60 ms added) green: nothing you notice. C (60-200 ms) orange:
 * calls may stutter while something downloads. D and F (200 ms or more) red.
 */
export function rateGrade(grade: BufferbloatGrade | null): Tone {
  if (grade === null) return "grey";
  if (grade === "A+" || grade === "A" || grade === "B") return "green";
  if (grade === "C") return "orange";
  return "red";
}

export const rateOpenConnections = (n: number | null): Tone =>
  n === null ? "grey" : n < THRESHOLDS.openConnections ? "green" : "orange";
export const rateHalfClosed = (n: number | null): Tone =>
  n === null ? "grey" : n < THRESHOLDS.halfClosed ? "green" : "orange";
export const rateAppConnections = (n: number | null): Tone =>
  n === null ? "grey" : n < THRESHOLDS.appConnections ? "green" : "orange";

/**
 * MTU: 1500 passing is green. A router answering "fragmentation needed (MTU N)" is normal on PPPoE, DSL and
 * tunnels and only information (no color). Orange only for a black hole: big packets vanish without that answer.
 */
export function rateMtu(m: MtuReading | null): Tone | undefined {
  if (!m || m.state === "unknown") return "grey";
  if (m.state === "pass") return "green";
  if (m.state === "black-hole") return "orange";
  return undefined; // reported by a router, or this Mac's own interface: information
}

/**
 * Crowded channel: 6 or more other networks on ours. Crowding alone limits nothing you can measure, so it is
 * information unless noise or signal-to-noise also suffer (see `wifiTones` and the interference verdict).
 */
export const rateChannelCrowding = (n: number | null): Tone =>
  n === null ? "grey" : n < THRESHOLDS.crowdedChannel ? "green" : "orange";

export function snr(rssi: number | null, noise: number | null): number | null {
  return rssi !== null && noise !== null ? rssi - noise : null;
}

/** The debounced tone when the live view has one, else the tone just measured. */
function held<T extends Tone | undefined>(r: Readings, key: StableKey, raw: T): T {
  const s = r.stable?.[key];
  if (s === undefined) return raw;
  return (s === "info" ? undefined : s) as T;
}

const ORDER: Tone[] = ["green", "blue", "grey", "orange", "red"];

/** The worse of several tones (red > orange > grey > blue > green). */
export function worst(...tones: Tone[]): Tone {
  return tones.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), "green");
}

/**
 * Contradiction rule: every internet packet passes through the router, so the router cannot really be
 * slower than the internet. When the internet ping is lower than the router ping, the router's ping and
 * jitter are unreliable (routers answer pings to themselves at low priority) and shown blue. The same
 * holds for loss: router loss while the internet loses nothing is the router dropping pings to itself.
 */
export function routerUnreliable(router: PingStats | null, internet: PingStats | null): boolean {
  if (!router || !internet || router.avg === null || internet.avg === null) return false;
  return internet.avg < router.avg;
}

export function routerLossUnreliable(router: PingStats | null, internet: PingStats | null): boolean {
  if (!router || !internet) return false;
  // Pings to the router lost (even all of them) while pings through it to the internet arrive: the router
  // drops or ignores pings to itself. Many ISP routers never answer them.
  // A router that never answers while packets pass through it to the internet forwards traffic: its silence
  // says nothing, even when an internet ping was lost on the way.
  return router.lossPct > 0 && internet.received > 0 && (internet.lossPct === 0 || router.received === 0);
}

/** All tones of the router, with the contradiction rule applied. */
export function routerTones(r: Readings): { ping: Tone; jitter: Tone; loss: Tone; unreliable: boolean } {
  const unreliable = routerUnreliable(r.router, r.internet);
  // Uneven router pings while pings through it to the internet are steady: the router answers pings to itself
  // unevenly (or AWDL delays a few), forwarding is fine. The same contradiction rule, for jitter.
  const jitterUnreliable =
    r.internet !== null &&
    r.internet.received > 0 &&
    r.internet.jitter !== null &&
    rateInternetJitter(r.internet.jitter) === "green";
  const lossUnreliable = routerLossUnreliable(r.router, r.internet);
  const ping = r.router?.received === 0 ? "red" : rateRouterPing(r.router?.avg ?? null);
  const jitterTone = rateRouterJitter(r.router?.jitter ?? null);
  const loss = r.router ? rateLoss(r.router.lossPct, r.router.sent - r.router.received) : "grey";
  // A router that never answers while the internet does: information (C4), on every reading, never red.
  const silent = lossUnreliable && r.router?.received === 0;
  // Router and internet both silent: pings blocked or the line down; the router's own reading says nothing.
  // Also when the internet wasn't measured: a silent router alone proves nothing.
  if (r.router?.received === 0 && (r.internet === null || r.internet.received === 0))
    return { ping: "grey", jitter: "grey", loss: "grey", unreliable: false };
  return {
    ping: held(r, "routerPing", (unreliable || silent) && ping !== "green" ? "blue" : ping),
    jitter: held(r, "routerJitter", (unreliable || jitterUnreliable) && jitterTone !== "green" ? "blue" : jitterTone),
    loss: held(r, "routerLoss", lossUnreliable && loss !== "green" ? "blue" : loss),
    unreliable:
      (unreliable && (ping !== "green" || jitterTone !== "green")) ||
      (jitterUnreliable && jitterTone !== "green" && ping === "green") ||
      (lossUnreliable && loss !== "green"),
  };
}

export function internetTones(r: Readings): { ping: Tone; jitter: Tone; loss: Tone; overall: Tone } {
  const unreachable = r.internet !== null && r.internet.received === 0;
  // No ping answers, but the web check works: pings are blocked on this network. Not measured, not red.
  // Without the web check yet (the first refresh), it is unknown too: never "your provider" on a guess.
  if (unreachable && (r.captive?.checked || r.captive === null))
    return { ping: "grey", jitter: "grey", loss: "grey", overall: "grey" };
  const ping = held(r, "internetPing", unreachable ? "red" : rateInternetPing(r.internet?.avg ?? null));
  const jitterTone = held(r, "internetJitter", unreachable ? "grey" : rateInternetJitter(r.internet?.jitter ?? null));
  const loss = held(
    r,
    "internetLoss",
    r.internet ? rateLoss(r.internet.lossPct, r.internet.sent - r.internet.received) : "grey",
  );
  return { ping, jitter: jitterTone, loss, overall: worst(ping, jitterTone, loss) };
}

export function wifiTones(r: Readings): { rssi: Tone; noise: Tone; snr: Tone; linkRate: Tone | undefined } {
  const w = r.wifi;
  const rssi = held(r, "rssi", rateRssi(w?.rssi ?? null));
  return {
    rssi,
    noise: held(r, "noise", rateNoise(validNoise(w?.rssi ?? null, w?.noise ?? null))),
    snr: held(r, "snr", rateSnr(snr(w?.rssi ?? null, validNoise(w?.rssi ?? null, w?.noise ?? null)))),
    linkRate: held(
      r,
      "linkRate",
      rateLinkRate(w?.txRate ?? null, w?.phyMode ?? null, w?.channelWidth ?? null, {
        internetDown: networkDownload(r),
        rssiTone: rssi,
      }),
    ),
  };
}

/** The DNS lookup's tone, debounced in the live view. */
export function dnsTone(r: Readings): Tone {
  return r.dns ? held(r, "dns", rateDns(r.dns.lookupMs, r.dns.failed)) : "grey";
}

/**
 * Download and upload by impact (sources in docs/claims.md). Download: from 25 Mbps nothing you do is limited
 * (4K needs about 15, the FCC's 2015 benchmark was 25), under 25 orange (4K or several streams may suffer),
 * under 5 red (below Netflix's 5 Mbps for Full HD 1080p). Upload: from 3 Mbps calls are fine (Zoom 1080p needs 3.8, group 720p 2.6),
 * under 3 orange, under 1.2 red (below Zoom's 1:1 720p call).
 */
export function rateDownload(mbps: number | null): Tone {
  if (mbps === null) return "grey";
  return mbps >= 25 ? "green" : mbps >= 5 ? "orange" : "red";
}

export function rateUpload(mbps: number | null): Tone {
  if (mbps === null) return "grey";
  return mbps >= 3 ? "green" : mbps >= 1.2 ? "orange" : "red";
}

/** Download speed in plain words. */
export function downloadWords(mbps: number | null): string {
  if (mbps === null) return "Not measured";
  if (mbps >= 100) return "Plenty for everything";
  if (mbps >= 25) return "Fine for 4K and calls";
  return "May limit 4K or several streams";
}

/** Upload speed in plain words. */
export function uploadWords(mbps: number | null): string {
  if (mbps === null) return "Not measured";
  if (mbps >= 10) return "Good for video calls";
  if (mbps >= 3) return "Fine for calls";
  return "May limit video calls";
}
