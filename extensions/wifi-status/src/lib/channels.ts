import type { NearbyNetwork, WiFiSnapshot } from "./types";
import { barsCard, svgDoc, type BarSpec } from "./visual";

export interface ChannelRow {
  band: "2.4" | "5" | "6";
  channel: number;
  networks: number;
  /** Combined strength of the networks on it, in dBm (power sum). */
  combinedDbm: number | null;
  names: string[];
  isCurrent: boolean;
  isRecommended: boolean;
  /** Networks overlapping this channel at your width (what the recommendation compares). */
  overlapping: number;
}

export interface ChannelReport {
  rows: ChannelRow[];
  current: { band: string; channel: number; overlapping: number } | null;
  recommended: { channel: number; overlapping: number } | null;
  headline: string;
}

/**
 * A 5 GHz channel the router can use at this width: 165 has no 40/80 MHz partner, and 160 MHz exists only as
 * 36-64 and 100-128. Recommending another would quietly drop the router to a narrower channel.
 */
export function validAt5GHz(channel: number, width: number): boolean {
  if (width <= 20) return true;
  if (width >= 160) return (channel >= 36 && channel <= 64) || (channel >= 100 && channel <= 128);
  return channel !== 165;
}

const CANDIDATES: Record<"2.4" | "5" | "6", number[]> = {
  "2.4": [1, 6, 11],
  // Non-DFS first: DFS channels (52-144) must move away when weather radar appears.
  "5": [
    36, 40, 44, 48, 149, 153, 157, 161, 165, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144,
  ],
  "6": [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85, 89, 93],
};
/** Networks weaker than this hardly take airtime from yours. */
const STRONG_DBM = -80;

const DFS = new Set([52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144]);

/** The range of 20 MHz channel numbers a network occupies, from its primary channel and width. */
export function span(band: string, channel: number, width: number | null): [number, number] {
  const w = width ?? 20;
  if (band === "2.4") return [channel - 2, channel + 2 + (w === 40 ? 4 : 0)];
  const n = Math.max(1, w / 20); // channels in the block
  const step = 4;
  const base = band === "6" ? 1 : channel >= 149 ? 149 : channel >= 100 ? 100 : 36;
  const start = base + Math.floor((channel - base) / (step * n)) * step * n;
  return [start, start + step * (n - 1)];
}

const overlaps = (a: [number, number], b: [number, number]) => a[0] <= b[1] && b[0] <= a[1];

function powerSum(dbms: number[]): number | null {
  if (!dbms.length) return null;
  return Math.round(10 * Math.log10(dbms.reduce((s, d) => s + 10 ** (d / 10), 0)));
}

/** Removes our own network from a scan: the strongest one on our channel close to our signal. */
export function withoutOwn(networks: NearbyNetwork[], wifi: WiFiSnapshot | null): NearbyNetwork[] {
  if (!wifi?.channel) return networks;
  if (wifi.bssid) return networks.filter((n) => n.bssid !== wifi.bssid);
  const own = networks
    .filter(
      (n) =>
        n.channel === wifi.channel && n.band === wifi.band && wifi.rssi !== null && Math.abs(n.rssi - wifi.rssi) <= 6,
    )
    .sort((a, b) => b.rssi - a.rssi)[0];
  return own ? networks.filter((n) => n !== own) : networks;
}

/** The sentence under the Nearby Networks headline (the view and its preview use the same words). */
export function channelIntro(total: number, named: boolean): string {
  return `${total} networks found nearby, yours included${named ? "" : " (names need Location access)"}. Bars show how many networks overlap each channel at your channel width; networks weaker than −80 dBm are left out, because they barely take airtime.`;
}

export function analyzeChannels(all: NearbyNetwork[], wifi: WiFiSnapshot | null): ChannelReport {
  const networks = withoutOwn(all, wifi).filter((n) => n.band && n.channel > 0);
  const width = wifi?.channelWidth ?? 20;
  // Only networks strong enough to compete for airtime (−80 dBm or stronger) count as crowding.
  const overlapAt = (band: string, channel: number) => {
    const mine = span(band, channel, band === "2.4" ? Math.min(width, 20) : width);
    return networks.filter(
      (n) => n.band === band && n.rssi >= STRONG_DBM && overlaps(mine, span(band, n.channel, n.channelWidth)),
    ).length;
  };

  const band = wifi?.band ?? null;
  let recommended: ChannelReport["recommended"] = null;
  if (band) {
    const width = wifi?.channelWidth ?? 20;
    const scored = CANDIDATES[band]
      .filter((c) => band !== "5" || validAt5GHz(c, width))
      .map((c, i) => ({ channel: c, overlapping: overlapAt(band, c), order: i }));
    scored.sort((a, b) => a.overlapping - b.overlapping || a.order - b.order);
    recommended = scored[0] ?? null;
  }
  const current =
    band && wifi?.channel ? { band, channel: wifi.channel, overlapping: overlapAt(band, wifi.channel) } : null;
  // When your channel is as good as the best candidate, it is the recommendation: no switch.
  if (current && recommended && recommended.overlapping >= current.overlapping) {
    recommended = { channel: current.channel, overlapping: current.overlapping };
  }

  const keys = new Map<string, NearbyNetwork[]>();
  for (const n of networks) {
    const k = `${n.band}|${n.channel}`;
    keys.set(k, (keys.get(k) ?? []).concat(n));
  }
  if (current) {
    const k = `${current.band}|${current.channel}`;
    if (!keys.has(k)) keys.set(k, []);
  }
  if (recommended && band) {
    const k = `${band}|${recommended.channel}`;
    if (!keys.has(k)) keys.set(k, []);
  }
  const rows: ChannelRow[] = [...keys.entries()].map(([k, list]) => {
    const [b, c] = k.split("|");
    const channel = Number(c);
    return {
      band: b as ChannelRow["band"],
      channel,
      networks: list.length,
      combinedDbm: powerSum(list.map((n) => n.rssi)),
      names: list.map((n) => n.ssid ?? "Hidden name"),
      isCurrent: current?.band === b && current.channel === channel,
      isRecommended: band === b && recommended?.channel === channel,
      overlapping: overlapAt(b, channel),
    };
  });
  const bandOrder = { "2.4": 0, "5": 1, "6": 2 };
  rows.sort((a, b) => bandOrder[a.band] - bandOrder[b.band] || a.channel - b.channel);

  let headline = "Not on Wi-Fi: no channel to compare.";
  if (current && recommended) {
    if (recommended.channel === current.channel || recommended.overlapping >= current.overlapping) {
      headline = `Your channel ${current.channel} is already the least crowded (${plural(current.overlapping)}).`;
    } else if (current.overlapping - recommended.overlapping < CLEARLY_BETTER) {
      // A channel only slightly freer is no reason to change: never "switch" unless it is clearly better.
      headline = `No other channel is clearly better (${plural(current.overlapping)} on yours): leave the channel on Auto.`;
    } else {
      headline = `Switch your router to channel ${recommended.channel} (${plural(recommended.overlapping)} instead of ${current.overlapping}).`;
      if (DFS.has(recommended.channel))
        headline += " It is a channel shared with weather radar: the router may need a minute to start on it.";
    }
  }
  return { rows, current, recommended, headline };
}

function plural(n: number): string {
  return `${n} network${n === 1 ? "" : "s"}`;
}

/**
 * One band's channels as thin bars: height = networks overlapping that channel at your width; the
 * recommendation in the accent, your channel outlined.
 */
export function channelChartSvg(report: ChannelReport, band: "2.4" | "5" | "6", width = 460): string {
  const rows = report.rows.filter((r) => r.band === band);
  const bars: BarSpec[] = rows.map((r) => ({
    label: String(r.channel),
    value: r.overlapping,
    focus: r.isCurrent && r.isRecommended ? "both" : r.isCurrent ? "you" : r.isRecommended ? "best" : undefined,
    caption: r.isCurrent && r.isRecommended ? "you, best" : r.isCurrent ? "you" : r.isRecommended ? "best" : undefined,
  }));
  const body = barsCard(0, 0, width, 240, `${band} GHz channels`, "overlapping at your width", bars);
  return svgDoc(
    width,
    240,
    `${band} GHz channels: ${rows.map((r) => `${r.channel}: ${r.overlapping}`).join(", ")}`,
    body,
  );
}

/**
 * Another channel is clearly better only when at least this many fewer networks overlap it at your width:
 * one or two networks more or less is noise between scans, and switching costs a router restart.
 */
const CLEARLY_BETTER = 3;

export function clearlyBetter(report: ChannelReport): boolean {
  const { current, recommended } = report;
  return Boolean(
    current &&
    recommended &&
    recommended.channel !== current.channel &&
    current.overlapping - recommended.overlapping >= CLEARLY_BETTER,
  );
}

/** The report with the recommendation kept only when it is clearly better (else your channel is the best). */
export function calmRecommendation(report: ChannelReport): ChannelReport {
  if (clearlyBetter(report) || !report.current) return report;
  const current = report.current;
  return {
    ...report,
    recommended: { channel: current.channel, overlapping: current.overlapping },
    rows: report.rows.map((r) => ({
      ...r,
      isRecommended: r.band === current.band && r.channel === current.channel,
    })),
  };
}

/** The Nearby Networks pane in words: what it means, the status, and a recommendation only when clearly better. */
export function nearbySummary(report: ChannelReport): {
  sentence: string;
  status: string;
  recommendation: string | null;
  subtitle: string;
} {
  const c = report.current;
  if (!c) {
    return {
      sentence: "Not on Wi-Fi: there is no channel to compare.",
      status: "Nothing to compare.",
      recommendation: null,
      subtitle: "Not on Wi-Fi",
    };
  }
  const share = `${c.overlapping} other network${c.overlapping === 1 ? "" : "s"} overlap${c.overlapping === 1 ? "s" : ""} channel ${c.channel} (${c.band} GHz) at your width.`;
  if (clearlyBetter(report)) {
    const r = report.recommended!;
    return {
      sentence: "Neighboring networks crowd your channel, and another one is clearly freer.",
      status: share,
      recommendation: `Switch your router to channel ${r.channel}: ${r.overlapping} overlapping instead of ${c.overlapping}.`,
      subtitle: `Try ch ${r.channel}`,
    };
  }
  return {
    sentence:
      c.overlapping === 0
        ? "Your channel is free: nothing to change."
        : "No other channel is clearly better: leave the channel on Auto.",
    status: share,
    recommendation: null,
    // Short for the narrow list column: the row's title stays whole.
    subtitle: `Ch ${c.channel}, ${c.overlapping === 0 ? "free" : "fine"}`,
  };
}
