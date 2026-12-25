import { RESTART_BOTH, RESTART_MODEM, SLOW_DOWNLOAD_STEPS, SQM_STEPS } from "./copy";
import {
  diagnose,
  floodingApp,
  isHotspot,
  namesHidden,
  networkName,
  onWifi,
  type Diagnosis,
  type DiagnosisState,
  type FixId,
  wifiUnavailable,
  vpnCarriesInternet,
  isTunnel,
  recentSpeedTest,
  networkSpeedTest,
  missingReadings,
  notMeasuredDiagnosis,
  wifiUnavailableDiagnosis as diagnoseWifiUnavailable,
} from "./diagnose";
import { aiCheck } from "./ai-check";
import { appDisplayName } from "./parse/lsof";
import {
  activities as activityList,
  joinLabels,
  worstActivity,
  type Activity,
  type ActivityInput,
  type CauseId,
} from "./activities";
import { fittingStep, quantizeLine, runningMedian, SCALES, type ChartKeys, type ScaleKey } from "./calm";
import {
  calmChartSvg,
  CALM_CHART_H,
  CALM_PLOT_W,
  OVERVIEW_W,
  overviewParts,
  factsSvgs,
  type Fact,
  GLANCE_ROW_H,
  SPARK_W,
  type GlanceRow,
  type OverviewSpec,
  plotted,
  type ListRowSpec,
  type Series,
  type Tile,
  type BandSpec,
  type PathHighlight,
  type PathNode,
  type NodeKind,
} from "./visual";
import {
  internetTones,
  rateChannelCrowding,
  dnsTone as dnsToneOf,
  rateDownload,
  rateGrade,
  rateMtu,
  rateUpload,
  routerTones,
  snr,
  expectedLinkRate,
  networkDownload,
  THRESHOLDS,
  validNoise,
  wifiTones,
  worst,
} from "./thresholds";
import type { Readings, Tone } from "./types";

export type MetricId =
  | "linkRate"
  | "snr"
  | "rssi"
  | "noise"
  | "routerPing"
  | "routerJitter"
  | "routerLoss"
  | "internetPing"
  | "internetJitter"
  | "internetLoss"
  | "dnsLookup"
  | "openConnections"
  | "halfClosed"
  | "trafficIn"
  | "trafficOut";

export interface HistoryPoint {
  t: number;
  values: Partial<Record<MetricId, number | null>>;
}

/**
 * Writes an SVG and returns the URL to put in markdown. With `keys`, a calm writer (calm.ts) may keep the
 * previous image while only `fine` changed within the last 10 s.
 */
export type ChartWriter = (name: string, svg: string, keys?: ChartKeys) => string;

export interface MetaRow {
  label: string;
  text: string;
  tone?: Tone;
  /** A separator line before this row (the view draws Raycast's own). */
  separator?: boolean;
}

export interface Item {
  id: string;
  title: string;
  /** The verdict's sentence as shown (it can differ from the diagnosis, e.g. "Working fine…"). */
  meaning?: string;
  /** Shown in the list row. */
  value: string;
  /** Key numbers inline in the row (layers). */
  subtitle?: string;
  /** What "Copy Value" copies. */
  copyValue: string;
  /** Undefined for plain information (no tag). */
  tone?: Tone;
  tag?: string;
  /** Icon hint for the row (mapped to a Raycast icon by the view). */
  icon: IconKey;
  markdown: string;
  metadata: MetaRow[];
  fixes: FixId[];
  links: { title: string; url: string }[];
  /** For "Ask AI about this": a one-line description of the item. */
  aiContext: string;
  /** "Copy Check for AI": set on the verdict and on every layer. */
  aiCheck?: string;
  /**
   * Outside the ideal range but limiting nothing you do (impact rule): shown as quiet information, no accent
   * and no tag. Only orange readings can be quiet; red always limits.
   */
  quiet?: boolean;
  /** The list row's accessory: a plain word for a reading that limits you ("Slow", "Losing packets"). */
  word?: string;
}

export type IconKey =
  | "verdict"
  | "wifi"
  | "signal"
  | "router"
  | "globe"
  | "dns"
  | "computer"
  | "app"
  | "path"
  | "lock"
  | "vpn"
  | "hotspot"
  | "ethernet"
  | "login";

export interface Section {
  title: string;
  items: Item[];
}

export interface MainModel {
  diagnosis: Diagnosis;
  /** The verdict; its markdown and metadata are the Overview's detail pane. */
  verdict: Item;
  /** Video calls, gaming, 4K streaming and big downloads. */
  activities: Activity[];
  /** The verdict's steps (at most 3), as shown on the Overview. */
  steps: string[];
  /** The layers that limit what you do (accent and steps); every other orange reading is quiet. */
  limiting: LayerId[];
  /** This Mac and the path (open connections, MTU, VPN, public IP) as one item. */
  macPath: Item;
  banners: Item[];
  /** One row per layer, in the order a packet travels. */
  layers: Item[];
  /** Every reading on its own, grouped by layer: for the report and the AI tool. */
  details: Section[];
  /** The path diagram's nodes and highlight (the Overview's path image). */
  path: { nodes: PathNode[]; highlight: PathHighlight | null; tunnel: { from: number; label: string } | null };
}

const TONE_TAG: Record<Tone, string> = {
  green: "Good",
  orange: "Degraded",
  red: "Bad",
  blue: "Info",
  grey: "Not measured",
};
export function historyPoint(r: Readings): HistoryPoint {
  const w = r.wifi?.associated ? { ...r.wifi, noise: validNoise(r.wifi.rssi, r.wifi.noise) } : null;
  return {
    t: r.at,
    values: {
      linkRate: w?.txRate ?? null,
      snr: snr(w?.rssi ?? null, w?.noise ?? null),
      rssi: w?.rssi ?? null,
      noise: w?.noise ?? null,
      routerPing: r.router?.avg ?? null,
      routerJitter: r.router?.jitter ?? null,
      routerLoss: r.router?.lossPct ?? null,
      internetPing: r.internet?.avg ?? null,
      internetJitter: r.internet?.jitter ?? null,
      internetLoss: r.internet?.lossPct ?? null,
      dnsLookup: r.dns?.lookupMs ?? null,
      openConnections: r.connections?.total ?? null,
      halfClosed: r.connections?.halfClosed ?? null,
      trafficIn: r.traffic?.inMbps ?? null,
      trafficOut: r.traffic?.outMbps ?? null,
    },
  };
}

const ms = (v: number | null | undefined) => (v === null || v === undefined ? "–" : minus(`${fmtNum(v)} ms`));
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${fmtNum(v)} %`);
/** Minus sign (U+2212), not a hyphen, in every displayed number. */
export const minus = (s: string) => s.replace(/(^|[\s(±])-(?=\d)/g, "$1−");
const dbm = (v: number | null | undefined) => (v === null || v === undefined ? "–" : minus(`${v} dBm`));
/** Speeds the same way on every surface: one decimal below 10 Mbps, whole from 10; a dash without a unit. */
export const mbps = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} Mbps`;

export function fmtNum(v: number): string {
  if (Math.abs(v) >= 100) return String(Math.round(v));
  return String(Math.round(v * 10) / 10);
}

export function wifiStandard(phyMode: string | null, band: string | null): string | null {
  switch (phyMode) {
    case "802.11be":
      return "Wi-Fi 7";
    case "802.11ax":
      return band === "6" ? "Wi-Fi 6E" : "Wi-Fi 6";
    case "802.11ac":
      return "Wi-Fi 5";
    case "802.11n":
      return "Wi-Fi 4";
    case "802.11a":
    case "802.11b":
    case "802.11g":
      return "Legacy";
    default:
      return null;
  }
}

interface Explanation {
  what: string;
  /** Rule in words, e.g. "Good is under 10 ms; over 30 ms is a problem." */
  rule?: string;
  why?: string;
  cause?: string;
  steps?: string[];
  fixes?: FixId[];
}

export interface ItemInput {
  id: string;
  title: string;
  value: string;
  copyValue?: string;
  tone?: Tone;
  tag?: string;
  icon: IconKey;
  explain: Explanation;
  metadata?: MetaRow[];
  chart?: { metric: MetricId; unit: string; guides?: { value: number; label: string }[] };
  links?: { title: string; url: string }[];
}

/**
 * Text from outside (network names chosen by whoever runs the network) as plain markdown text: every markdown
 * character escaped, so "![](https://…)" can't become an image that loads a remote URL.
 */
export const mdText = (s: string) => s.replace(/[\\`*_{}[\]()#+!|<>~]/g, (c) => `\\${c}`);

export const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Status in words for AI text (never a color name). */
const TONE_STATUS_WORD: Record<Tone, string> = {
  green: "good",
  orange: "degraded",
  red: "bad",
  blue: "for information",
  grey: "not measured",
};

export function makeItem(input: ItemInput): Item {
  const tone = input.tone;
  // The same template as the layer panes: a bold lead, plain sentences, then "What to do".
  const e = input.explain;
  const lines: string[] = [`**${input.title}: ${mdText(input.value)}.** ${e.what}`];
  // Banners explain a state and offer its fix (Show Network Name), even when grey.
  const unmeasured = tone === "grey" && !input.id.startsWith("banner-");
  if (unmeasured) {
    // Not measured: no cause or steps for something nothing was measured about.
    lines.push("Not measured this time: the next check tries again.");
  } else if (tone && tone !== "green" && (e.why || e.rule || e.cause)) {
    // A blue reading is not judged against the thresholds, so its rule would only confuse.
    const rule = tone === "blue" ? undefined : e.rule;
    lines.push([e.why, rule, e.cause ? `Likely cause: ${lowerFirst(e.cause)}` : undefined].filter(Boolean).join(" "));
  } else if (e.rule) {
    lines.push(e.rule);
  }
  if (tone && tone !== "green" && !unmeasured && e.steps?.length) {
    lines.push("**What to do**", e.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"));
  }
  return {
    id: input.id,
    title: input.title,
    value: input.value,
    copyValue: input.copyValue ?? input.value,
    tone,
    tag: tone ? (input.tag ?? TONE_TAG[tone]) : input.tag,
    icon: input.icon,
    markdown: lines.join("\n\n"),
    metadata: input.metadata ?? [],
    fixes: tone && tone !== "green" && !unmeasured ? (e.fixes ?? []) : [],
    links: input.links ?? [],
    aiContext: `${input.title}: ${input.value}${tone ? ` (${TONE_STATUS_WORD[tone]})` : ""}`,
  };
}

/** "1500 passes", "1492 bytes (normal for this line)", "1420 bytes (this Mac's VPN)". */
export function mtuValue(m: Readings["mtu"]): string {
  if (!m || m.state === "unknown") return "–";
  if (m.state === "pass") return "1500 passes";
  if (m.state === "reported") return `${m.reported} bytes (normal for this line)`;
  if (m.state === "local-limit") return `${m.largest ?? "?"} bytes (this Mac's VPN)`;
  return `${m.largest} bytes (1500 gets no answer)`;
}

/** A plain word per reading for the list row, never jargon; at most 12 characters (the list's tag column). */
export const PROBLEM_WORD: Record<string, string> = {
  rssi: "Weak signal",
  snr: "Weak signal",
  noise: "Interference",
  "link-rate": "Slow link",
  channel: "Crowded",
  "router-ping": "Slow",
  "router-jitter": "Uneven",
  "router-loss": "Packet loss",
  "router-address": "No answer",
  "under-load": "Lags",
  "internet-ping": "Slow",
  "internet-jitter": "Uneven",
  "internet-loss": "Packet loss",
  "login-page": "Login needed",
  "line-speed": "Slow line",
  "dns-lookup": "Slow lookups",
  "dns-consistency": "Mismatched",
  mtu: "Too big",
  "open-connections": "Too many",
  "half-closed": "Too many",
};

/** The plain word for a limiting reading: "No answer" and "Failing" where nothing came back. */
function problemWord(i: Item): string {
  if (/^(No answer|Failed|Fails)/.test(i.value)) return i.id.startsWith("dns") ? "Failing" : "No answer";
  // Every packet lost is no answer at all, not "packet loss".
  if (i.id.endsWith("-loss") && /^100\b/.test(i.value)) return "No answer";
  if (i.id.startsWith("app-")) return "Too many";
  return PROBLEM_WORD[i.id] ?? "Check this";
}

/** Short, sentence-case tag for a row: "Ping 140 ms", "No answer", "DNS failed", "MTU 1452". */
export function shortTag(i: Item): string {
  // Rows whose own tag already names the problem ("Lag +210 ms", "9 networks", "Login page").
  if (i.tag && ["under-load", "login-page", "line-speed", "channel"].includes(i.id)) return i.tag;
  const v = i.value.split(" (")[0];
  if (i.tone === "blue") return `${SHORT_NAME[i.id] ?? i.title} unreliable`;
  if (v === "No router") return "None";
  // The DNS row's number is already beside the tag: the tag says what it means.
  if (i.id === "dns-lookup" && v !== "Failed") return "Slow lookup";
  if (/^(No answer|Failed|Fails)$/.test(v))
    return i.id.startsWith("dns") ? "DNS failed" : i.id === "mtu" ? "MTU fails" : "No answer";
  const name = SHORT_NAME[i.id] ?? i.title.replace(/^\d\. /, "");
  if (i.id === "open-connections" || i.id === "half-closed")
    return `${v} ${i.id === "half-closed" ? "closing" : "open"}`;
  if (i.id.startsWith("app-")) return `${name}: ${v.replace(" connections", "")}`;
  return `${name} ${v}`;
}

const SHORT_NAME: Record<string, string> = {
  rssi: "Signal",
  snr: "SNR",
  noise: "Noise",
  "link-rate": "Link",
  channel: "Channel",
  "router-ping": "Ping",
  "router-jitter": "Jitter",
  "router-loss": "Loss",
  "internet-ping": "Ping",
  "internet-jitter": "Jitter",
  "internet-loss": "Loss",
  "dns-lookup": "DNS",
  "dns-consistency": "DNS answer",
  mtu: "MTU",
  "router-address": "Router",
};

/** The technical name, for the line after the plain sentence: "Internet ping 140 ms (latency)". */
const TECH: Record<string, string> = {
  rssi: "Signal strength (RSSI)",
  snr: "Signal-to-noise ratio (SNR)",
  noise: "Noise floor",
  "link-rate": "Link rate (PHY rate)",
  channel: "Channel",
  "router-ping": "Router ping (latency)",
  "router-jitter": "Router jitter",
  "router-loss": "Router packet loss",
  "router-address": "Router",
  "internet-ping": "Internet ping (latency)",
  "internet-jitter": "Internet jitter",
  "internet-loss": "Internet packet loss",
  "dns-lookup": "DNS lookup time",
  "dns-consistency": "DNS answer compared with Google's 8.8.8.8",
  "open-connections": "Open connections",
  "half-closed": "Half-closed connections (TIME_WAIT, CLOSE_WAIT)",
  mtu: "Largest packet (MTU)",
};

function technical(i: Item): string {
  const name = TECH[i.id] ?? (i.id.startsWith("app-") ? `${i.title.replace(/^\d\. /, "")} connections` : i.title);
  return `${name}: ${i.value}`;
}

/** Lowercases the first letter for use after a colon, but never a name or an acronym ("Wi-Fi Status", "DNS"). */
export const lowerFirst = (s: string) =>
  /^(Wi-Fi|Mac\b|macOS|Tailscale|WireGuard|Mullvad|NordVPN|Proton|Raycast|Apple|Google|Cloudflare|AirDrop|AirPlay|Location|iPhone|AbuseIPDB)/.test(
    s,
  ) || /^[A-Z]{2}/.test(s)
    ? s
    : s.charAt(0).toLowerCase() + s.slice(1);

/** One plain sentence: what the reading means for the user, no jargon. */
function plainImpact(i: Item, r: Readings): string {
  const app = i.id.startsWith("app-") ? i.title.replace(/^\d\. /, "") : null;
  switch (i.id) {
    case "rssi":
      // Orange (−60 to −67) still carries calls; only red is the cell edge.
      return i.tone === "red"
        ? "Wi-Fi is weak where you are: pages load slowly and calls may drop."
        : "Wi-Fi is getting weaker where you are: fine for now, but speed drops first.";
    case "snr": {
      // Quiet air: the gap is small because the signal is low, not because of noise.
      const quiet = wifiTones(r).noise === "green";
      return quiet
        ? "Your Wi-Fi signal is low compared to the background: speed drops and calls may stutter."
        : "Your Wi-Fi barely stands out from the background noise: speed drops and calls may stutter.";
    }
    case "noise":
      return "Other devices or networks interfere with your Wi-Fi.";
    case "link-rate": {
      const down = networkDownload(r);
      return down !== null && (r.wifi?.txRate ?? 0) < down
        ? "Your Wi-Fi is slower than your internet, so downloads can't reach your line's speed."
        : "The weak signal keeps your Wi-Fi link slow, so downloads can't be fast.";
    }
    case "channel":
      return "Many neighboring networks share your channel, so Wi-Fi gets slower at busy times.";
    case "router-ping":
    case "router-jitter":
    case "router-loss":
      return i.tone === "blue"
        ? r.router?.received === 0
          ? "Your router doesn't answer pings at all, while the internet answers through it: it just ignores pings to itself. Traffic through the router isn't affected."
          : i.id === "router-loss"
            ? "Your router skipped some pings to itself while every ping through it arrived. Traffic through the router isn't affected."
            : "Your router answers pings slowly, or your Mac's Wi-Fi briefly switches channels for AirDrop or AirPlay. Traffic through the router isn't affected."
        : "Your router answers slowly or drops packets: everything you do online waits for it.";
    case "router-address":
      return r.route.gateway
        ? "Your router doesn't answer pings (some routers never do)."
        : "Your Mac has no router to talk to.";
    case "internet-ping":
      return r.internet?.received === 0 ? "Nothing on the internet answers." : "Games lag and pages start late.";
    case "internet-jitter":
      return "Video calls may stutter: answer times jump around.";
    case "internet-loss":
      return r.internet?.received === 0
        ? "Nothing on the internet answers."
        : "Calls may freeze and downloads restart: some packets get lost.";
    case "under-load":
      return "Calls, games and remote sessions lag whenever something big downloads or uploads.";
    case "login-page":
      return "Nothing loads until you log in on the network's page.";
    case "line-speed":
      return "Big downloads, uploads and video calls are slow on this line.";
    case "dns-lookup":
      return r.dns?.failed ? "Websites can't be found: name lookups fail." : "Websites take longer to start loading.";
    case "dns-consistency":
      return "Some websites may be blocked or redirected by your DNS.";
    case "open-connections":
    case "half-closed":
      return "Your router may run out of room for new connections, so some websites may not load.";
    case "mtu":
      return r.mtu?.state === "black-hole"
        ? "Full-size packets vanish somewhere on the way without a message: some pages may hang half-loaded."
        : "Large packets don't fit through your line in one piece. Usually harmless; it matters only if some pages hang half-loaded.";
    default:
      return app
        ? `${app} keeps unusually many connections open, which can fill your router's connection table.`
        : i.title;
  }
}

/** Threshold bands per metric, drawn behind the sparklines. */
const BANDS: Partial<Record<MetricId, BandSpec>> = {
  // Built from the same thresholds as the rows, so a chart line never disagrees with a color.
  rssi: { kind: "higher", green: THRESHOLDS.rssi.green, red: THRESHOLDS.rssi.red },
  noise: { kind: "lower", green: THRESHOLDS.noise.green, red: THRESHOLDS.noise.red },
  snr: { kind: "higher", green: THRESHOLDS.snr.green, red: THRESHOLDS.snr.red },
  routerPing: { kind: "lower", green: THRESHOLDS.routerPing.green, red: THRESHOLDS.routerPing.red },
  routerJitter: { kind: "lower", green: THRESHOLDS.routerJitter.green, red: THRESHOLDS.routerJitter.red },
  routerLoss: { kind: "lower", green: 0.001, red: THRESHOLDS.loss.red },
  internetPing: { kind: "lower", green: THRESHOLDS.internetPing.green, red: THRESHOLDS.internetPing.red },
  internetJitter: { kind: "lower", green: THRESHOLDS.internetJitter.green, red: THRESHOLDS.internetJitter.red },
  internetLoss: { kind: "lower", green: 0.001, red: THRESHOLDS.loss.red },
  dnsLookup: { kind: "lower", green: THRESHOLDS.dns.green, red: THRESHOLDS.dns.red },
  // Link rate is judged against what the link could do (no fixed band); connections are information only.
};

export type LayerId = "wifi" | "router" | "internet" | "dns" | "mac" | "path";

interface LayerDef {
  id: LayerId;
  title: string;
  icon: IconKey;
  /** One sentence: what this layer is. */
  what: string;
  /** Metric item ids in display order. */
  ids: string[];
  /** Items that don't count for the layer's color (shown as banners instead). */
  ignoreTone?: string[];
}

const LAYERS: LayerDef[] = [
  {
    id: "wifi",
    title: "Wi-Fi",
    icon: "wifi",
    what: "This is the radio link between your Mac and the router.",
    ids: ["rssi", "snr", "noise", "link-rate", "channel", "band", "standard", "network", "access-point"],
    ignoreTone: ["network", "access-point"],
  },
  {
    id: "router",
    title: "Router",
    icon: "router",
    what: "Every packet to the internet goes through your router.",
    ids: ["router-ping", "router-jitter", "router-loss", "router-address", "under-load"],
  },
  {
    id: "internet",
    title: "Internet",
    icon: "globe",
    what: "This is the line from your router through your provider to the internet.",
    ids: ["internet-ping", "internet-jitter", "internet-loss", "login-page", "line-speed"],
  },
  {
    id: "dns",
    title: "DNS",
    icon: "dns",
    what: "DNS turns website names into addresses before anything loads.",
    ids: ["dns-lookup", "dns-consistency", "dns-source"],
  },
  {
    id: "mac",
    title: "This Mac",
    icon: "computer",
    // From the website-won't-load article, corrected: a full table makes many sites time out, never a 403.
    what: "The internet connections this Mac keeps open (and the ones still closing: TIME_WAIT, CLOSE_WAIT), local network and VPN ranges left out. Hundreds are normal for a busy browser. Your router tracks every device's connections in one table of limited size; if it fills up, new connections time out on many sites at once, and a router restart (unplug it for 10 to 30 seconds) clears it. A single website answering 403 or 429 is that website refusing you, not a full table.",
    ids: ["open-connections", "half-closed", "app-0", "app-1", "app-2", "app-none"],
  },
  {
    id: "path",
    title: "Path",
    icon: "path",
    what: "This is the packet size your line carries, and the address websites see.",
    ids: ["mtu", "public-ip", "ip-reputation"],
  },
];

/** Each layer card: the hero reading and three stats (ids of the layer's items). */
const CARD: Record<LayerId, { hero: string; stats: string[] }> = {
  wifi: { hero: "rssi", stats: ["snr", "noise", "link-rate"] },
  router: { hero: "router-ping", stats: ["router-jitter", "router-loss", "answers"] },
  internet: { hero: "internet-ping", stats: ["internet-jitter", "internet-loss", "answers"] },
  dns: { hero: "dns-lookup", stats: ["dns-source", "cached", "dns-consistency"] },
  mac: { hero: "open-connections", stats: ["half-closed", "app-0", "app-1"] },
  path: { hero: "mtu", stats: ["provider", "vpn", "mtu-state"] },
};

const STAT_LABEL: Record<string, string> = {
  snr: "SNR",
  noise: "Noise",
  "link-rate": "Link rate",
  "router-jitter": "Jitter",
  "router-loss": "Loss",
  "internet-jitter": "Jitter",
  "internet-loss": "Loss",
  answers: "Answers",
  "dns-source": "Source",
  cached: "Repeat lookup",
  "dns-consistency": "Same as Google",
  "half-closed": "Closing",
  "app-0": "Most",
  "app-1": "Next",
  provider: "Provider",
  vpn: "VPN",
  "mtu-state": "Limited by",
};

const HERO_LABEL: Record<string, string> = {
  rssi: "Signal",
  "router-ping": "Ping to router",
  "internet-ping": "Ping to internet",
  "dns-lookup": "Lookup",
  "open-connections": "Open connections",
  mtu: "Largest packet",
};

const HERO_ICON: Record<LayerId, NodeKind> = {
  wifi: "wifi",
  router: "router",
  internet: "internet",
  dns: "dns",
  mac: "mac",
  path: "path",
};

/** "3.1 ms" → ["3.1", "ms"]; values without a known unit stay whole. */
function splitUnit(v: string): [string, string | undefined] {
  const m = v.match(/^(.*?)\s(ms|dBm|dB|Mbps|%|bytes)$/);
  return m ? [m[1], m[2]] : [v, undefined];
}

function layerCard(id: LayerId, items: Item[], r: Readings) {
  const c = CARD[id];
  const byId = new Map(items.map((i) => [i.id, i]));
  const hero = byId.get(c.hero);
  if (!hero) return null;
  const extra: Record<string, { value: string; tone?: Tone }> = {
    answers:
      id === "router" && r.router
        ? { value: `${r.router.received} of ${r.router.sent}` }
        : id === "internet" && r.internet
          ? { value: `${r.internet.received} of ${r.internet.sent}` }
          : { value: "–" },
    cached: {
      value: r.dns?.cachedMs !== null && r.dns?.cachedMs !== undefined ? ms(r.dns.cachedMs) : "–",
    },
    provider: { value: shortProvider(r.publicIp?.provider) ?? "–" },
    vpn: { value: r.vpn?.active ? (r.vpn.name ?? "On") : "Off" },
    "mtu-state": {
      value: {
        pass: "Nothing",
        reported: "Router",
        "local-limit": "This Mac",
        "black-hole": "Unknown hop",
        unknown: "–",
      }[r.mtu?.state ?? "unknown"],
      tone: r.mtu?.state === "black-hole" ? "orange" : undefined,
    },
  };
  const stats = c.stats
    .map((sid) => {
      const it = byId.get(sid);
      // Apps: the name is the label, the count the value ("CHROME HELPER" / "48").
      if (it && sid.startsWith("app-"))
        return { label: it.title.replace(/^\d\. /, ""), value: it.value.replace(/ connections?$/, ""), tone: it.tone };
      if (it && sid === "dns-source")
        return { label: "Source", value: it.value.replace(/ \(.*\)$/, "").replace(/ assigned$/, "") };
      if (it) return { label: STAT_LABEL[sid] ?? it.title, value: it.value, tone: it.tone };
      const e = extra[sid];
      return e ? { label: STAT_LABEL[sid] ?? sid, value: e.value, tone: e.tone } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  // The Path card's hero is the packet size as a number; the explanation stays in the words below.
  const mtuSize =
    r.mtu?.state === "pass" ? 1500 : r.mtu?.state === "reported" ? (r.mtu.reported ?? r.mtu.largest) : r.mtu?.largest;
  const [value, unit] =
    id === "path" ? (mtuSize ? [String(mtuSize), "bytes"] : ["–", undefined]) : splitUnit(hero.value);
  return {
    heroId: c.hero,
    statIds: c.stats.filter((sid) => byId.has(sid)),
    metric: {
      label: HERO_LABEL[c.hero] ?? hero.title,
      icon: HERO_ICON[id],
      value,
      unit,
      tone: hero.tone,
      stats,
    },
  };
}

export interface BuildOptions {
  /** The live view's chart scales (calm.ts ScaleTracker); without them the smallest scale that fits. */
  scales?: Partial<Record<ScaleKey, [number, number]>>;
  /** The live view holds activity verdicts like tones (3 samples); identity without. */
  holdActivities?: (list: Activity[], input: ActivityInput) => Activity[];
  /**
   * The live view holds each layer's key number (the list row's subtitle) like the Overview's images: a new
   * number at most every 10 s, at once when the look changes (calm.ts createNumberHold). The rows, the Overview
   * tiles and rows and the panes' facts all read this one snapshot, so they never disagree. Identity without.
   */
  holdNumbers?: (live: Record<LayerId, string>, coarse: string) => Record<LayerId, string>;
}

/** What the activity rules need, from the readings (the live view passes calm, median readings). */
export function activityInput(r: Readings) {
  const t = internetTones(r);
  const blocked = t.overall === "grey";
  const net = networkSpeedTest(r);
  const recent = recentSpeedTest(r);
  const answered = Boolean(r.internet && r.internet.received > 0 && !blocked);
  return {
    pingMs: answered ? r.internet!.avg : null,
    jitterMs: answered ? r.internet!.jitter : null,
    lossPct: answered ? r.internet!.lossPct : null,
    lost: r.internet ? r.internet.sent - r.internet.received : 0,
    // Bufferbloat from the last hour (it changes with load); speeds from the last test on this network.
    grade: recent?.grade ?? null,
    downMbps: net?.downloadMbps ?? null,
    upMbps: net?.uploadMbps ?? null,
  };
}

/** Builds everything the main command shows. Pure: the same readings always give the same model. */
export function buildMainModel(
  r: Readings,
  history: HistoryPoint[],
  chart: ChartWriter,
  opts: BuildOptions = {},
): MainModel {
  const diagnosis = diagnose(r);
  const usingWifi = onWifi(r);
  const inputs = new Map<string, ItemInput>();
  // The per-reading items keep their explanations; their own charts aren't drawn (the layer charts are).
  const mk = (i: ItemInput) => {
    inputs.set(i.id, i);
    return makeItem(i);
  };
  const details: Section[] = [];
  if (usingWifi) {
    details.push({ title: "Connection", items: connectionItems(r, mk) });
    details.push({ title: "Wi-Fi Signal", items: signalItems(r, mk) });
  }
  details.push({ title: "Router", items: [...routerItems(r, mk), ...verdictRows(r, mk, "router")] });
  details.push({
    title: `Internet (${r.internet?.target ?? "1.1.1.1"})`,
    items: [...internetItems(r, mk), ...verdictRows(r, mk, "internet")],
  });
  details.push({ title: "DNS", items: dnsItems(r, mk) });
  details.push({ title: "This Mac", items: macItems(r, mk) });
  details.push({ title: "Path", items: pathItems(r, mk) });
  const byId = new Map(details.flatMap((d) => d.items).map((i) => [i.id, i]));

  const input = activityInput(r);
  const computed = activityList(input);
  const acts = opts.holdActivities ? opts.holdActivities(computed, input) : computed;
  // Layer tones first, to decide which layer limits you.
  const rough = LAYERS.map((def) => layerTone(def, r, byId, usingWifi));
  const v = impactVerdict(
    r,
    diagnosis,
    LAYERS.map((d, i) => ({ id: d.id, title: d.title, tone: rough[i] })),
    acts,
  );
  // A layer limits you when it is red, when the verdict points at it, or when its reading makes an activity
  // stutter (impact rule). Every other orange reading is quiet information.
  const worstAct = worstActivity(acts);
  const actLayer = worstAct?.cause ? CAUSE_LAYER[worstAct.cause] : null;
  const limiting = LAYERS.filter(
    (d, i) => rough[i] === "red" || d.id === v.layer || (d.id === actLayer && rough[i] === "orange"),
  ).map((d) => d.id);
  // The displayed key numbers: one snapshot for the list rows, the Overview and the panes' facts.
  const live = Object.fromEntries(LAYERS.map((d) => [d.id, layerSubtitle(d.id, r)])) as Record<LayerId, string>;
  const shown = opts.holdNumbers ? opts.holdNumbers(live, JSON.stringify([rough, limiting])) : live;
  const layers = LAYERS.map((def) =>
    layerItem(def, r, byId, inputs, history, chart, usingWifi, {
      verdictSteps: def.id === v.layer ? v.steps : undefined,
      limiting: limiting.includes(def.id),
      scales: opts.scales,
      subtitle: shown[def.id],
    }),
  );
  const path = pathModel(r, diagnosis, layers, v);
  // The verdict already says "This network needs you to log in": no second row for it.
  const banners = bannerItems(r, mk).filter((b) => !(b.id === "banner-login" && diagnosis.state === "login-page"));
  const verdict = verdictItem(
    r,
    diagnosis,
    v,
    layers,
    path,
    chart,
    acts,
    banners,
    history,
    opts.scales,
    Boolean(opts.holdNumbers),
  );
  const macPath = macPathItem(
    r,
    layers.find((l) => l.id === "layer-mac")!,
    layers.find((l) => l.id === "layer-path")!,
    chart,
  );
  const steps = v.steps.filter((st) => st !== "Nothing to do.");
  return { diagnosis, verdict, activities: acts, steps, limiting, macPath, banners, layers, details, path };
}

function worstOf(input: (Tone | undefined)[]): Tone | undefined {
  const tones = input.filter((t): t is Tone => t !== undefined);
  const measured = tones.filter((t) => t !== "grey");
  if (!measured.length) return tones.length ? "grey" : undefined;
  return worst(...measured);
}

/** "Example Telecom GmbH" → "Example Telecom": the legal form adds nothing in a row. */
export function shortProvider(name: string | null | undefined): string | null {
  return name ? name.replace(/[,\s]+(GmbH|AG|Inc\.?|Ltd\.?|LLC|S\.?A\.?|B\.?V\.?|Corp\.?|plc|Co\.?)$/i, "") : null;
}

/** The one key number of the row ("−52 dBm", "3.1 ms"); the rest is in the pane's card. */
function layerSubtitle(id: LayerId, r: Readings): string {
  const w = r.wifi;
  switch (id) {
    case "wifi":
      return dbm(w?.rssi);
    case "router":
      return r.router?.received === 0 ? "No answer" : ms(r.router?.avg);
    case "internet":
      return r.internet?.received === 0 ? "No answer" : ms(r.internet?.avg);
    case "dns":
      return r.dns?.failed ? "Failed" : ms(r.dns?.lookupMs);
    case "mac":
      return r.connections ? `${r.connections.total} open` : "–";
    case "path": {
      const m = r.mtu;
      const mtu =
        !m || m.state === "unknown"
          ? "MTU –"
          : m.state === "pass"
            ? "MTU 1500"
            : m.reported || m.largest
              ? `MTU ${m.reported ?? m.largest}`
              : "MTU –";
      return mtu;
    }
  }
}

/** Rows that explain a layer best when tied on tone (later = stronger). */
const LEAD = ["router-ping", "internet-ping", "router-loss", "internet-loss", "line-speed", "under-load", "login-page"];

/**
 * One plain sentence per layer when it limits nothing you do (the Overview says what goes well as clearly as
 * what doesn't).
 */
const GOOD_SENTENCE: Record<LayerId, string> = {
  wifi: "Your Wi-Fi carries everything you do without holding it back.",
  router: "Your router passes your traffic on without delay.",
  internet: "Your internet line is quick and steady enough for calls, games and streaming.",
  dns: "Websites start loading without waiting for their addresses.",
  mac: "This Mac keeps a normal number of connections open.",
  path: "Nothing on the way to the internet limits you.",
};

/** The calm chart per layer: which metric, its label and unit. */
const CHART: Partial<Record<LayerId, { metric: MetricId; label: string; unit: string }>> = {
  wifi: { metric: "rssi", label: "Signal, last 3 minutes", unit: "dBm" },
  router: { metric: "routerPing", label: "Ping to router, last 3 minutes", unit: "ms" },
  internet: { metric: "internetPing", label: "Ping to internet, last 3 minutes", unit: "ms" },
  dns: { metric: "dnsLookup", label: "DNS lookup, last 3 minutes", unit: "ms" },
  mac: { metric: "openConnections", label: "Open connections, last 3 minutes", unit: "" },
};

/** A layer's tone from its readings, before the verdict decides what limits you. */
function layerTone(def: LayerDef, r: Readings, byId: Map<string, Item>, usingWifi: boolean): Tone | undefined {
  if (def.id === "wifi" && (wifiUnavailable(r) || !usingWifi)) return "grey";
  const items = def.ids.map((id) => byId.get(id)).filter((i): i is Item => Boolean(i));
  const toned = items.filter((i) => i.tone && !def.ignoreTone?.includes(i.id));
  // A layer whose key reading wasn't measured is "not measured", even if a side reading is good.
  const heroTone = items.find((i) => i.id === CARD[def.id].hero)?.tone;
  const worstTone = worstOf(toned.map((i) => i.tone!));
  return heroTone === "grey" && (worstTone === "green" || worstTone === undefined) ? "grey" : worstTone;
}

interface LayerContext {
  /** The verdict's steps, for the layer the verdict points at: one list, one wording, one order. */
  verdictSteps?: string[];
  /** This layer limits what you do: accent, tag and steps. Otherwise an orange reading is quiet information. */
  limiting: boolean;
  scales?: Partial<Record<ScaleKey, [number, number]>>;
  /** The displayed key number (BuildOptions.holdNumbers); the live one without. */
  subtitle?: string;
}

/** The first number in a text ("−53 dBm" → "−53", "120 open" → "120"), or null. */
const firstNumber = (t: string) => t.match(/[−-]?\d+(?:[.,]\d+)?/)?.[0] ?? null;

/** Puts the displayed number in place of the live one ("6.2 ms" while the reading is already 6.4). */
function withShownNumber(text: string, live: string, shown: string): string {
  if (live === shown) return text;
  const a = firstNumber(live);
  const b = firstNumber(shown);
  return a !== null && b !== null && text.includes(a) ? text.replace(a, b) : text;
}

/** The layer's calm chart: the hero metric's running median on a fixed scale, or "" without data. */
function layerChart(def: LayerDef, history: HistoryPoint[], chart: ChartWriter, ctx: LayerContext): string {
  const c = CHART[def.id];
  if (!c) return "";
  const line = runningMedian(history.map((h) => h.values[c.metric] ?? null));
  // No reading at all: no chart. One reading: the chart says "Collecting…" until the second arrives.
  if (!line.some((v) => v !== null)) return "";
  const steps = SCALES[c.metric];
  const range = ctx.scales?.[c.metric] ?? steps[fittingStep(steps, line)];
  const threshold = BANDS[c.metric]?.green ?? null;
  const svg = calmChartSvg({ label: c.label, icon: HERO_ICON[def.id], values: line, range, unit: c.unit, threshold });
  const url = chart(`layer-${def.id}`, svg, {
    // "Collecting…" turns into the line the moment there are two points: a coarse change, rebuilt at once.
    coarse: `${range.join(",")}|${threshold}|${plotted(line) >= 2}`,
    fine: quantizeLine(line, range, CALM_PLOT_W, CALM_CHART_H),
  });
  const unit = c.unit ? ` ${c.unit}` : "";
  return `![${mdText(minus(`${c.label}, on a fixed scale from ${range[0]} to ${range[1]}${unit}`))}](${url})`;
}

function layerItem(
  def: LayerDef,
  r: Readings,
  byId: Map<string, Item>,
  inputs: Map<string, ItemInput>,
  history: HistoryPoint[],
  chart: ChartWriter,
  usingWifi: boolean,
  ctx: LayerContext,
): Item {
  if (def.id === "wifi" && wifiUnavailable(r)) {
    // The helper failed on the Wi-Fi port: Wi-Fi carries the traffic, its readings are missing (never "Ethernet").
    const what = "Wi-Fi carries your traffic, but its readings (signal, noise, link rate) couldn't be read this time.";
    return {
      id: "layer-wifi",
      title: "Wi-Fi",
      value: "–",
      subtitle: "–",
      copyValue: what,
      tone: "grey",
      tag: undefined,
      icon: "wifi",
      markdown: `**Not measured.** ${what}\n\n**Status:** not measured. The next refresh tries again; router, internet and DNS checks still run.`,
      metadata: [],
      fixes: [],
      links: [],
      aiContext: `Wi-Fi: ${what}`,
      aiCheck: aiCheck(r, "wifi"),
    };
  }
  if (def.id === "wifi" && !usingWifi) {
    const off = r.wifi?.powerOn === false;
    const what = off
      ? "Wi-Fi is off."
      : r.route.interface
        ? "Wi-Fi isn't in use: a cable (Ethernet) carries the traffic."
        : "Not connected.";
    return {
      id: "layer-wifi",
      title: "Wi-Fi",
      value: off ? "Off" : "Not in use",
      subtitle: off ? "Off" : "Not in use",
      copyValue: what,
      tone: "grey",
      tag: off ? "Off" : r.route.gateway ? "Ethernet" : "Not connected",
      icon: "wifi",
      markdown: `**Nothing to do.** ${what}\n\n**Status:** ${off ? "off" : "not in use"}. The router, internet and DNS checks still run on the connection you use.`,
      metadata: [],
      fixes: [],
      links: [],
      aiContext: `Wi-Fi: ${what}`,
    };
  }
  const items = def.ids.map((id) => byId.get(id)).filter((i): i is Item => Boolean(i));
  const toned = items.filter((i) => i.tone && !def.ignoreTone?.includes(i.id));
  const tone = layerTone(def, r, byId, usingWifi);
  const culprit = toned
    .filter((i) => i.tone === tone && tone !== "green")
    .sort(
      (a, b) =>
        ["red", "orange", "blue", "grey"].indexOf(a.tone!) - ["red", "orange", "blue", "grey"].indexOf(b.tone!) ||
        // At the same tone the verdict's own evidence leads: a missing answer or loss before a slow ping.
        LEAD.indexOf(b.id) - LEAD.indexOf(a.id),
    )[0];

  // The pattern of every pane: (1) what it means for you, (2) the status, the chart, (3) at most 3 steps when
  // something limits you, (4) the matching actions (⌘K).
  const lines: string[] = [];
  const problems = items.filter(
    (i) => i.tone && i.tone !== "green" && i.tone !== "grey" && !def.ignoreTone?.includes(i.id),
  );
  const hidden = items.some((i) => (i.id === "network" || i.id === "access-point") && i.tone === "grey");
  const actionable = problems.filter((p) => p.tone !== "blue");
  const limiting = ctx.limiting && actionable.length > 0;
  const quiet = !limiting && tone === "orange";
  const steps: string[] = [];
  if (limiting) {
    const seen = new Set<string>();
    const causes = new Set<string>();
    const impacts = new Set<string>();
    const status: string[] = [];
    for (const p of actionable) {
      const e = inputs.get(p.id)?.explain;
      const rule = e?.rule ? ` ${e.rule}` : "";
      // The same likely cause is said once.
      const cause = e?.cause && !causes.has(e.cause) ? ` Likely cause: ${lowerFirst(e.cause)}` : "";
      if (e?.cause) causes.add(e.cause);
      // The same plain sentence once (router ping, jitter and loss share one).
      const impact = plainImpact(p, r);
      if (!impacts.has(impact)) lines.push(`**${impact}**`);
      impacts.add(impact);
      status.push(`${technical(p)}.${rule}${cause}`);
      for (const st of e?.steps ?? []) {
        // The same advice in other words counts once (first four words).
        const key = st
          .toLowerCase()
          .replace(/[^a-z0-9 ]/g, "")
          .split(" ")
          .slice(0, 4)
          .join(" ");
        if (!seen.has(key) && st !== "Nothing to do.") {
          seen.add(key);
          steps.push(st);
        }
      }
    }
    // One sentence leads; the others join the status.
    const [lead, ...more] = lines.splice(0);
    lines.push(lead, `**Status:** ${[...more.map((m) => m.replace(/\*\*/g, "")), ...status].join(" ")}`);
  } else if (quiet) {
    // Fine but not perfect: quiet information, never a verdict and no steps.
    const first = inputs.get(actionable[0]?.id ?? "")?.explain;
    lines.push(
      `**${GOOD_SENTENCE[def.id]}**`,
      `**Status:** fine for what you do. Not ideal: ${actionable.map((p) => technical(p)).join("; ")}.${first?.rule ? ` ${first.rule}` : ""}`,
    );
  } else {
    const blue = problems.find((p) => p.tone === "blue");
    lines.push(
      blue
        ? `**${plainImpact(blue, r)}**\n\n**Status:** fine for what you do. ${technical(blue)}, but pings through the router to the internet are steady, so this reading says nothing about your connection.`
        : tone === "grey"
          ? `**Not measured.** ${def.what}\n\n**Status:** these readings couldn't be taken this time; the next refresh tries again.`
          : tone === undefined
            ? `**For information.** ${def.what}`
            : `**${GOOD_SENTENCE[def.id]}**\n\n**Status:** good. ${items.some((i) => i.tone === "grey") ? "The readings that could be measured are in the good range." : "All readings are in the good range."}`,
    );
  }
  // The chart first, all text below it.
  const image = layerChart(def, history, chart, ctx);
  if (image) lines.unshift(image);
  const caveat = def.id === "internet" || def.id === "dns" ? vpnCaveat(r) : null;
  if (caveat) lines.push(caveat.kind === "full" ? `**${mdText(caveat.text)}**` : mdText(caveat.text));
  if (limiting) {
    const own = ctx.verdictSteps?.filter((st) => st !== "Nothing to do.") ?? [];
    lines.push(
      "**What to do**",
      (own.length ? own : steps)
        .slice(0, 3)
        .map((st, i) => `${i + 1}. ${st}`)
        .join("\n"),
    );
  }
  if (hidden) {
    const denied = r.names?.authorization === "denied";
    lines.push(
      `_${denied ? "Network name and access point are hidden: Location is off for Wi-Fi Status. Open Location Settings (⌘K) to show them." : "Network name and access point are hidden until macOS allows Location. Show Network Name (⌘K) asks once; Location is used only for names."}_`,
    );
  }

  // Key values as native labels, live (every ~2 s): the hero reading and its stats first, then the other facts
  // (channel, band, standard, security, location access, …), each value once.
  const spec = layerCard(def.id, items, r);
  const cardIds = new Set<string>(spec ? [spec.heroId, ...spec.statIds] : []);
  const accentIf = (t: Tone | undefined) => (limiting && (t === "orange" || t === "red") ? t : undefined);
  const meta: MetaRow[] = [];
  if (spec) {
    const m = spec.metric;
    meta.push({
      label: m.label,
      text: m.value === "–" ? "–" : `${m.value}${m.unit ? ` ${m.unit}` : ""}`,
      tone: accentIf(m.tone),
    });
    // The hero number as the list row shows it (one snapshot), so the pane and its row always agree.
    if (ctx.subtitle !== undefined)
      meta[0].text = withShownNumber(meta[0].text, layerSubtitle(def.id, r), ctx.subtitle);
    for (const st of m.stats ?? []) meta.push({ label: st.label, text: st.value, tone: accentIf(st.tone) });
  }
  for (const i of items) {
    if (cardIds.has(i.id) || ((i.id === "network" || i.id === "access-point") && i.tone === "grey")) continue;
    meta.push({ label: i.title.replace(/^\d\. /, ""), text: i.value, tone: accentIf(i.tone) });
  }
  // Everything else measured for this layer (transmit power, roams, the second target, IPv6).
  for (const m of extraMeta(def.id, r)) if (!meta.some((x) => x.label === m.label)) meta.push(m);
  const shownValues = meta.map((m) => m.text.toLowerCase());
  for (const i of items) {
    for (const m of inputs.get(i.id)?.metadata ?? []) {
      const label = m.label.toLowerCase();
      const text = m.text.toLowerCase().replace(/ bytes$/, "");
      const dup =
        meta.some((x) => x.label.toLowerCase() === label) ||
        items.some((it) => it.title.toLowerCase().includes(label)) ||
        shownValues.some((v) => v.includes(text));
      if (!dup) meta.push(m);
    }
  }
  // The facts as designed images right under the chart (no metadata table under the picture).
  lines.splice(
    image ? 1 : 0,
    0,
    ...factsImages(`layer-${def.id}-facts`, def.title, metaFacts(meta), chart, spec ? meta[0].text : ""),
  );
  // Fixes only from readings that limit you (never from information, quiet readings or "not measured").
  // Show Network Name (or Open Location Settings) whenever the name is hidden: the pane mentions it.
  const nameFix: FixId[] = hidden
    ? [r.names?.authorization === "denied" ? "open-location-settings" : "grant-location"]
    : [];
  const fixes = [
    ...new Set([
      ...(limiting ? items.filter((i) => i.tone === "orange" || i.tone === "red").flatMap((i) => i.fixes) : []),
      ...nameFix,
    ]),
  ];
  const links = items.flatMap((i) => i.links).filter((l, idx, all) => all.findIndex((x) => x.url === l.url) === idx);
  const subtitle = ctx.subtitle ?? layerSubtitle(def.id, r);
  // Nothing in the layer is rated (connection counts are information only): no tag. Quiet: no tag either.
  const tag =
    tone === undefined || quiet || tone === "blue"
      ? undefined
      : tone === "green"
        ? "Good"
        : culprit
          ? shortTag(culprit)
          : TONE_TAG[tone];
  return {
    id: `layer-${def.id}`,
    title: def.title,
    value: subtitle,
    subtitle,
    copyValue: subtitle,
    tone,
    tag,
    icon: def.icon,
    markdown: lines.join("\n\n"),
    metadata: meta,
    fixes,
    links,
    aiContext: `${def.title}: ${subtitle}${tone ? ` (${TONE_STATUS_WORD[tone]})` : ""}`,
    aiCheck: aiCheck(r, def.id),
    quiet: quiet || undefined,
    word: limiting && culprit && (tone === "orange" || tone === "red") ? problemWord(culprit) : undefined,
  };
}

/** Readings that have no row of their own, shown as native labels in their layer's pane. */
function extraMeta(id: LayerId, r: Readings): MetaRow[] {
  const w = r.wifi;
  switch (id) {
    case "wifi": {
      const rows: MetaRow[] = [];
      if (w?.channelWidth) rows.push({ label: "Channel width", text: `${w.channelWidth} MHz` });
      // CoreWLAN's transmitPower is meant in mW, but some Macs report implausible values (1406): a Mac's radio
      // sends about 10 to 100 mW, so only 1 to 500 mW is shown.
      if (w?.txPower != null && w.txPower >= 1 && w.txPower <= 500)
        rows.push({ label: "Transmit power", text: `${w.txPower} mW` });
      if (w?.countryCode) rows.push({ label: "Country code", text: w.countryCode });
      if (w?.constrained) rows.push({ label: "Low Data Mode", text: "On" });
      // Without Location the access point is unknown: the pane's info line says why, no "Needs Location" fact.
      const s = r.session;
      if (s && (r.names?.bssid ?? w?.bssid))
        rows.push({
          label: "Access point changes",
          text: s.roams === 0 ? "None" : `${s.roams}, last ${agoText(r.at - (s.lastRoamAt ?? r.at))}`,
        });
      return rows;
    }
    case "internet": {
      const rows: MetaRow[] = [];
      const o = r.internetOther;
      if (o)
        rows.push({
          label: `Also pinged ${o.target}`,
          text: o.received === 0 ? "No answer" : `${ms(o.avg)}, ${pct(o.lossPct)} loss`,
        });
      if (r.ipv6) rows.push({ label: "IPv6", text: r.ipv6.works ? "Works" : "Not available" });
      return rows;
    }
    case "path": {
      const port = r.route.physical ?? r.route.interface;
      return port
        ? [
            {
              label: "Network port",
              text: r.route.physical && r.route.interface !== port ? `${port} (under ${r.route.interface})` : port,
            },
          ]
        : [];
    }
    default:
      return [];
  }
}

const agoText = (msAgo: number) => {
  const min = Math.round(msAgo / 60_000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
};

/**
 * The VPN in one plain line for the Internet, DNS and Speed panes and the Overview: it
 * carries your internet traffic (full tunnel, Tailscale exit node), or it is on but internet traffic goes
 * directly. Null without a VPN.
 */
export function vpnCaveat(r: Readings): { kind: "full" | "split"; text: string } | null {
  const name = r.vpn?.name ?? (isTunnel(r.route.interface) ? "a tunnel" : "VPN");
  if (vpnCarriesInternet(r))
    return {
      kind: "full",
      text: `Your VPN (${name}) carries your traffic, so these numbers measure the path through it, not your raw connection.`,
    };
  if (r.vpn?.active)
    return {
      kind: "split",
      text: `VPN on (${name}); internet traffic goes directly, so these numbers are your own connection.`,
    };
  return null;
}

/** Merges every "What to do" list in a pane into the first one, at most 3 steps. */
function oneStepList(blocks: string[]): string[] {
  const out: string[] = [];
  const steps: string[] = [];
  let at = -1;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i] === "**What to do**") {
      if (at < 0) at = out.push(blocks[i]);
      steps.push(
        ...(blocks[i + 1] ?? "")
          .split("\n")
          .map((l) => l.replace(/^\d+\. /, ""))
          .filter(Boolean),
      );
      i++;
    } else out.push(blocks[i]);
  }
  if (at >= 0)
    out.splice(
      at,
      0,
      [...new Set(steps)]
        .slice(0, 3)
        .map((st, i) => `${i + 1}. ${st}`)
        .join("\n"),
    );
  return out;
}

/**
 * A pane's plain facts as designed images (no metadata table under the picture): wrapped, never cut, split so
 * no image is taller than 400 px. Their look changes at once with a new set of facts; values at most every 10 s.
 */
export function factsImages(name: string, title: string, facts: Fact[], chart: ChartWriter, pinned = ""): string[] {
  if (!facts.length) return [];
  const keys: ChartKeys = {
    // `pinned`: the value the list row shows too (already held), drawn at once so the two never disagree.
    coarse: JSON.stringify([facts.map((f) => [f.label, f.focus]), pinned]),
    fine: facts.map((f) => f.value).join("|"),
  };
  return factsSvgs(title, facts).map(
    (svg, i) =>
      `![${mdText(`${title}: ${facts.map((f) => `${f.label} ${f.value}`).join(", ")}`)}](${chart(`${name}-${i + 1}`, svg, keys)})`,
  );
}

/** Metadata rows as facts (the accent only where the row limits you). */
export const metaFacts = (rows: MetaRow[]): Fact[] =>
  rows.map((m) => ({ label: m.label, value: m.text, focus: m.tone === "orange" || m.tone === "red" }));

/** The facts of This Mac & Path, for its facts card (no metadata table). */
export function macPathFacts(r: Readings): Fact[] {
  const c = r.connections;
  const apps = c?.topApps ?? [];
  const m = r.mtu;
  const mtu =
    !m || m.state === "unknown"
      ? "–"
      : m.state === "pass"
        ? "1500 bytes, normal"
        : m.state === "black-hole"
          ? `${m.largest ?? "?"}, 1500 vanishes`
          : `${m.reported ?? m.largest ?? "?"}, normal here`;
  const port = r.route.physical ?? r.route.interface;
  return [
    { label: "Open connections", value: c ? String(c.total) : "–" },
    { label: "Closing", value: c ? String(c.halfClosed) : "–" },
    { label: "Busiest app", value: apps[0] ? `${appDisplayName(apps[0].app)} ${apps[0].count}` : "–" },
    { label: "Next", value: apps[1] ? `${appDisplayName(apps[1].app)} ${apps[1].count}` : "–" },
    { label: "Largest packet", value: mtu, focus: m?.state === "black-hole" },
    { label: "Network port", value: port ?? "–" },
    {
      label: "VPN",
      value: r.vpn?.active
        ? `${r.vpn.name ?? "VPN"}${r.vpn.fullTunnel || r.vpn.tailscale?.exitNode ? ", all traffic" : ", own network"}`
        : "Off",
    },
    { label: "Public IP", value: r.publicIp?.ip ?? "–" },
    { label: "Provider", value: shortProvider(r.publicIp?.provider) ?? "–" },
    { label: "IPv6", value: r.ipv6 ? (r.ipv6.works ? "Works" : "Not available") : "–" },
  ];
}

/** This Mac and the path as one item: open connections, MTU, VPN and public IP. */
function macPathItem(r: Readings, mac: Item, path: Item, chart: ChartWriter): Item {
  const tone = worstOf([mac.tone, path.tone].filter((t): t is Tone => t !== undefined));
  const quiet = (mac.quiet || mac.tone !== "orange") && (path.quiet || path.tone !== "orange") && tone === "orange";
  const strip = (md: string) => md.split("\n\n");
  // The facts as a designed card (no metadata table under the picture).
  const facts = macPathFacts(r);
  // Open connections as the row shows them (the displayed snapshot).
  const open = mac.subtitle?.match(/^(\d+) open$/)?.[1];
  if (open) facts[0].value = open;
  const factsImage = factsImages("mac-path-facts", "This Mac and the path", facts, chart, open ?? "").join("\n\n");
  return {
    id: "mac-path",
    title: "This Mac & Path",
    value: `${mac.subtitle}, ${path.subtitle}`,
    subtitle: `${mac.subtitle}, ${path.subtitle}`,
    copyValue: `${mac.copyValue}, ${path.copyValue}`,
    tone,
    tag: mac.tag && (mac.tone === "orange" || mac.tone === "red") ? mac.tag : path.tag,
    word: mac.word ?? path.word,
    icon: "computer",
    // Charts first, all text below them; one "What to do" with at most 3 steps when both parts limit you.
    markdown: oneStepList(
      [factsImage, ...strip(mac.markdown), ...strip(path.markdown)].sort(
        (a, b) => Number(!a.startsWith("![")) - Number(!b.startsWith("![")),
      ),
    ).join("\n\n"),
    metadata: [],
    fixes: [...new Set([...mac.fixes, ...path.fixes])],
    links: [...mac.links, ...path.links].filter((l, i, all) => all.findIndex((x) => x.url === l.url) === i),
    aiContext: `${mac.aiContext}; ${path.aiContext}`,
    aiCheck: (mac.tone === "orange" || mac.tone === "red") && !mac.quiet ? mac.aiCheck : path.aiCheck,
    quiet: quiet || undefined,
  };
}

/** Path node index → layer: This Mac, Wi-Fi, Router, Internet, DNS. */
const NODE_LAYER: LayerId[] = ["mac", "wifi", "router", "internet", "dns"];

interface HighlightSpec {
  node: number;
  label: (r: Readings) => string;
  /** The reading that caused the verdict, shown under the node. */
  evidence: (r: Readings) => string;
}

const extraUnderLoad = (r: Readings) => {
  const s = r.lastSpeedTest;
  return s?.idleMs !== null && s?.idleMs !== undefined && s.loadedMs !== null
    ? `+${Math.round(s.loadedMs - s.idleMs)} ms`
    : "";
};

const HIGHLIGHT: Partial<Record<DiagnosisState, HighlightSpec>> = {
  "weak-signal": { node: 1, label: () => "Weak signal", evidence: (r) => dbm(r.wifi?.rssi) },
  interference: {
    node: 1,
    label: () => "Interference",
    // The same evidence as the diagnosis: noise when it is the cause, else the crowding count. An invalid
    // noise value (0, positive) is never shown.
    evidence: (r) => {
      const t = wifiTones(r);
      const noisy = t.noise === "red" || (t.noise === "orange" && t.snr !== "green");
      const noise = validNoise(r.wifi?.rssi ?? null, r.wifi?.noise ?? null);
      if (noisy && noise !== null) return `noise ${dbm(noise)}`;
      if (rateChannelCrowding(r.networksOnChannel) === "orange") return `${r.networksOnChannel} nearby`;
      return noise !== null ? `noise ${dbm(noise)}` : "–";
    },
  },
  "slow-link": { node: 1, label: () => "Slow link", evidence: (r) => `${fmtNum(r.wifi?.txRate ?? 0)} Mbps` },
  "router-struggling": {
    node: 2,
    label: () => "Your router is struggling",
    // The reading that makes it struggle: no answer, the loss, the ping, or the jitter.
    evidence: (r) => {
      const t = routerTones(r);
      if (r.router?.received === 0) return "no answer";
      if (r.router && t.loss === "red") return `${pct(r.router.lossPct)} loss`;
      if (t.ping !== "red" && t.jitter === "red") return `jitter ${ms(r.router?.jitter)}`;
      return ms(r.router?.avg);
    },
  },
  "router-unreliable": {
    node: 2,
    label: () => "Router pings unreliable",
    evidence: (r) => (r.router?.received === 0 ? "no answer" : ms(r.router?.avg)),
  },
  bufferbloat: {
    node: 2,
    // The node says the problem in words ("lag +210 ms"), never a healthy ping in the accent.
    label: () => "Lag under load",
    evidence: (r) => (extraUnderLoad(r) ? `lag ${extraUnderLoad(r)}` : `grade ${r.lastSpeedTest?.grade ?? "D"}`),
  },

  "provider-problem": {
    node: 3,
    label: (r) => (isHotspot(r) ? "Phone's mobile data" : "It's your provider"),
    // The same words as the Internet row: "no answer" when nothing came back.
    // The red reading itself: no answer, loss, the ping, or the jitter (the same words as the Internet row).
    evidence: (r) => {
      const t = internetTones(r);
      if (r.internet?.received === 0) return "no answer";
      if (t.loss === "red" && r.internet) return `${pct(r.internet.lossPct)} loss`;
      if (t.ping === "red") return ms(r.internet?.avg);
      if (t.jitter === "red") return `jitter ${ms(r.internet?.jitter)}`;
      return ms(r.internet?.avg);
    },
  },
  "no-internet": { node: 3, label: () => "No internet", evidence: () => "no answer" },
  "login-page": { node: 3, label: () => "Login page needed", evidence: () => "login page" },
  "vpn-in-the-way": { node: 3, label: (r) => `${r.vpn?.name ?? "VPN"} detour`, evidence: (r) => ms(r.internet?.avg) },
  "dns-slow": {
    node: 4,
    label: (r) => (r.dns?.failed ? "DNS doesn't answer" : "DNS is slow"),
    evidence: (r) => (r.dns?.failed ? "failed" : ms(r.dns?.lookupMs)),
  },
};

/**
 * A path node's value: the ping, or, when the layer is a problem because of loss or jitter, that reading (the
 * accent never lands on a healthy ping).
 */
function pingEvidence(p: Readings["router"], t: { ping: Tone; jitter: Tone; loss: Tone }, layer: Tone): string {
  if (p?.received === 0) return "no answer";
  const problem = layer === "orange" || layer === "red";
  if (p && problem && t.ping !== layer && t.loss === layer) return `${pct(p.lossPct)} loss`;
  if (p && problem && t.ping !== layer && t.jitter === layer) return `jitter ${ms(p.jitter)}`;
  return ms(p?.avg);
}

/** Mac → Wi-Fi → Router → Internet → DNS, each colored like its layer, with the key number. */
function pathModel(r: Readings, d: Diagnosis, layers: Item[], v: ImpactVerdict): MainModel["path"] {
  // A quiet layer (fine for what you do) is drawn neutral, like a good one.
  const tone = (id: LayerId) => {
    const l = layers.find((x) => x.id === `layer-${id}`);
    return l?.quiet ? "green" : (l?.tone ?? "grey");
  };
  const usingWifi = onWifi(r);
  const nodes: PathNode[] = [
    { kind: "mac", label: "This Mac", value: r.connections ? `${r.connections.total} open` : "–", tone: tone("mac") },
    usingWifi || wifiUnavailable(r)
      ? { kind: "wifi", label: "Wi-Fi", value: usingWifi ? dbm(r.wifi?.rssi) : "–", tone: tone("wifi") }
      : {
          kind: "ethernet",
          // Not connected at all is never "Ethernet".
          label: r.wifi?.powerOn === false ? "Wi-Fi off" : r.route.gateway ? "Ethernet" : "Not connected",
          value: r.wifi?.powerOn === false || !r.route.gateway ? "–" : "in use",
          tone: "grey",
        },
    {
      kind: "router",
      label: "Router",
      value: pingEvidence(r.router, routerTones(r), tone("router")),
      tone: tone("router"),
    },
    {
      kind: "internet",
      label: "Internet",
      value: pingEvidence(r.internet, internetTones(r), tone("internet")),
      tone: tone("internet"),
    },
    { kind: "dns", label: "DNS", value: r.dns?.failed ? "failed" : ms(r.dns?.lookupMs), tone: tone("dns") },
  ];
  // The slow-line verdict points at the line, like its Internet row; an activity verdict at its cause's layer.
  const slowLine = d.state === "all-good" && (d.tone === "orange" || d.tone === "red");
  const h: HighlightSpec | undefined = v.impact
    ? v.layer && v.evidence
      ? { node: NODE_LAYER.indexOf(v.layer), label: () => v.short, evidence: () => v.evidence! }
      : undefined
    : slowLine
      ? {
          node: 3,
          label: () => "Slow line",
          evidence: (x) => `${mbps(recentSpeedTest(x)?.downloadMbps)} down`,
        }
      : HIGHLIGHT[d.state];
  const highlight = h && h.node >= 0 ? { node: h.node, label: h.label(r), tone: v.tone } : null;
  // The suspect node shows the reading that caused the verdict, in the verdict's color (= the callout's).
  if (h && highlight) nodes[h.node] = { ...nodes[h.node], value: h.evidence(r), tone: v.tone };
  const ts = r.vpn?.tailscale;
  const tunnel =
    r.vpn?.active && (r.vpn.fullTunnel || ts?.exitNode)
      ? { from: 2, label: `${r.vpn.name ?? "VPN"}${ts?.relayed ? " (relayed)" : ""}` }
      : null;
  return { nodes, highlight, tunnel };
}

const joinTitles = (ls: { title: string }[]) => ls.map((l) => l.title).join(" and ");

/** The verdict in one sentence, built on what limits you (impact rule). */
interface ImpactVerdict {
  headline: string;
  meaning: string;
  tone: Tone;
  steps: string[];
  fixes: FixId[];
  /** The layer it points at (its steps and accent), or null. */
  layer: LayerId | null;
  /** A short title for the Overview row ("Nothing to fix", "Calls may stutter"). */
  short: string;
  /** The reading under the highlighted node ("2.1 Mbps up"). */
  evidence: string | null;
  /** Built from the activities rather than a diagnosis state. */
  impact: boolean;
}

const CAUSE_LAYER: Record<CauseId, LayerId> = {
  ping: "internet",
  jitter: "internet",
  loss: "internet",
  upload: "internet",
  download: "internet",
  grade: "router",
};

function causeEvidence(cause: CauseId, r: Readings): string {
  const i = activityInput(r);
  switch (cause) {
    case "ping":
      return ms(i.pingMs);
    case "jitter":
      return `jitter ${ms(i.jitterMs)}`;
    case "loss":
      return `${pct(i.lossPct)} loss`;
    case "upload":
      return `${mbps(i.upMbps)} up`;
    case "download":
      return `${mbps(i.downMbps)} down`;
    case "grade":
      return extraUnderLoad(r) ? `lag ${extraUnderLoad(r)}` : `grade ${i.grade ?? "–"}`;
  }
}

/** The cause in words, for the verdict's headline: "the internet answers in 62 ms". */
function causePhrase(cause: CauseId, value: number | null, r: Readings): string {
  const i = activityInput(r);
  // The same rounding as the activity's reason (whole from 10, one decimal below).
  const n = value === null ? "–" : value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10);
  switch (cause) {
    case "ping":
      return `the internet answers in ${n} ms`;
    case "jitter":
      return `answer times jump by ${n} ms`;
    case "loss":
      return `${n} % of packets get lost`;
    case "upload":
      return `upload is ${n} Mbps`;
    case "download":
      return `download is ${n} Mbps`;
    case "grade":
      return `bufferbloat grade ${i.grade ?? "–"}${extraUnderLoad(r) ? ` (${extraUnderLoad(r)} under load)` : ""}`;
  }
}

/** Steps per cause, cheapest first (at most 3). */
const CAUSE_STEPS: Record<CauseId, { steps: string[]; fixes: FixId[] }> = {
  ping: {
    steps: [
      "Pause big downloads, backups and cloud syncs, then check again.",
      "If you use Wi-Fi far from the router, move closer or use a cable for calls and games.",
      `If it stays high: ${RESTART_BOTH.charAt(0).toLowerCase()}${RESTART_BOTH.slice(1)}`,
    ],
    fixes: ["run-speed-test", "copy-support-report"],
  },
  jitter: {
    steps: [
      "Pause big downloads, backups and cloud syncs during calls.",
      "Move closer to the router, or use a cable for calls and games.",
      "Check Nearby Networks in case your channel is busy.",
    ],
    fixes: ["open-channel-scan", "restart-wifi"],
  },
  loss: {
    steps: [
      "Turn Wi-Fi off and on, then check again.",
      RESTART_BOTH,
      "If it continues, give your provider the report (Copy Report for Support).",
    ],
    fixes: ["restart-wifi", "copy-support-report"],
  },
  upload: {
    steps: [
      "Run the speed test again with nothing else uploading (cloud backups, photo sync).",
      "During calls, pause uploads and turn off your camera if it still stutters.",
      "If it stays this low, compare it with the upload your plan promises.",
    ],
    fixes: ["run-speed-test", "copy-support-report"],
  },
  download: {
    steps: [...SLOW_DOWNLOAD_STEPS],
    fixes: ["run-speed-test", "copy-support-report"],
  },
  grade: {
    steps: [...SQM_STEPS],
    fixes: ["open-router-admin", "run-speed-test"],
  },
};

/** "Video calls may stutter", "4K streaming is limited", "Big downloads may be slow" (downloads never stutter). */
function activityPhrase(a: Activity): string {
  if (a.id === "downloads") return `${a.label} ${a.verdict === "limited" ? "are slow" : "may be slow"}`;
  const plural = a.id === "video";
  return `${a.label} ${a.verdict === "limited" ? `${plural ? "are" : "is"} limited` : "may stutter"}`;
}

/** Why it is good, in one line: the activities that run smoothly and the readings behind them. */
function goodLine(r: Readings, acts: Activity[]): string {
  const smooth = acts.filter((a) => a.verdict === "smooth");
  const i = activityInput(r);
  const ping =
    i.pingMs !== null ? `the internet answers in ${ms(i.pingMs)}${i.lossPct === 0 ? " and loses nothing" : ""}` : null;
  const evidence = [ping, i.downMbps !== null ? `${mbps(i.downMbps)} down` : null].filter(Boolean);
  const unknown = acts.filter((a) => a.verdict === "unknown");
  const head = smooth.length
    ? `${joinLabels(smooth)} run${smooth.length === 1 && smooth[0].id !== "video" && smooth[0].id !== "downloads" ? "s" : ""} smoothly${evidence.length ? `: ${evidence.join("; ")}` : ""}.`
    : "Every reading that was measured is fine.";
  return unknown.length
    ? `${head} Run a speed test to check ${joinLabels(unknown).toLowerCase().replace("4k", "4K")}.`
    : head;
}

/**
 * The verdict names the one thing that limits you and what to do, or says "Nothing to fix" with one line on
 * why it is good. A diagnosis that names a broken part (provider, router, DNS, signal, …) stays as it is;
 * "all good", an unreliable router reading and Ethernet become an activity verdict. Readings that are fine
 * but not perfect never make a verdict (they are quiet information in their layer).
 */
function impactVerdict(
  r: Readings,
  d: Diagnosis,
  layers: { id: LayerId; title: string; tone: Tone | undefined }[],
  acts: Activity[],
): ImpactVerdict {
  const onCable = d.state === "not-on-wifi" && Boolean(r.route.gateway) && d.tone === "grey";
  const impact =
    (d.state === "all-good" && (d.tone === "green" || d.tone === "grey")) || d.state === "router-unreliable" || onCable;
  if (!impact) {
    const slowLine = d.state === "all-good";
    const node = HIGHLIGHT[d.state]?.node;
    return {
      headline: d.headline,
      meaning: d.meaning,
      tone: d.tone,
      steps: d.steps.slice(0, 3),
      fixes: d.fixes,
      layer: slowLine ? "internet" : node !== undefined ? NODE_LAYER[node] : null,
      short: slowLine
        ? "Slow line"
        : (HIGHLIGHT[d.state]?.label(r) ??
          (d.state === "wifi-unavailable" ? "No Wi-Fi readings" : d.headline.replace(/[.:].*$/, ""))),
      evidence: null,
      impact: false,
    };
  }
  const prefix = onCable ? "On Ethernet. " : "";
  const worstAct = worstActivity(acts);
  const red = layers.filter((l) => l.tone === "red");
  if (worstAct?.cause) {
    const c = CAUSE_STEPS[worstAct.cause];
    const others = acts.filter((a) => a.id !== worstAct.id && a.verdict === "smooth");
    return {
      // The headline names the activity's own number: the same as its reason below it.
      headline: `${activityPhrase(worstAct)}: ${causePhrase(worstAct.cause, worstAct.value, r)}.`,
      meaning: `${prefix}${worstAct.reason}${others.length ? ` ${joinLabels(others)} ${others.length === 1 && others[0].id !== "video" && others[0].id !== "downloads" ? "is" : "are"} fine.` : ""}`,
      tone: worstAct.verdict === "limited" ? "red" : "orange",
      steps: c.steps.slice(0, 3),
      fixes: c.fixes,
      layer: CAUSE_LAYER[worstAct.cause],
      short: activityPhrase(worstAct),
      evidence: causeEvidence(worstAct.cause, r),
      impact: true,
    };
  }
  if (red.length) {
    // A red reading always limits something: it is named, never hidden behind "nothing to fix".
    const first = red[0];
    return {
      headline: `${prefix}Working, but ${joinTitles(red)} ${red.length === 1 ? "has" : "have"} a problem.`,
      meaning: `The connection works, but ${joinTitles(red)} ${red.length === 1 ? "is" : "are"} outside the range where things run well. Select ${red.length === 1 ? "it" : "them"} for what to do.`,
      tone: "orange",
      steps: [`Select ${joinTitles(red)} in the list for what to do.`],
      fixes: [],
      layer: first.id,
      short: `${joinTitles(red)} problem`,
      evidence: null,
      impact: true,
    };
  }
  // Some key readings weren't measured (on Wi-Fi, on a cable, or behind an unreliable router reading): say so,
  // never "nothing to fix" on a guess. No Wi-Fi readings while Wi-Fi carries the traffic counts too.
  const missing = missingReadings(r);
  if (missing.length || wifiUnavailable(r) || (d.tone === "grey" && !onCable)) {
    const g = missing.length ? notMeasuredDiagnosis(missing) : wifiUnavailable(r) ? diagnoseWifiUnavailable() : d;
    return {
      headline: `${prefix}${g.headline}`,
      meaning: g.meaning,
      tone: "grey",
      steps: g.steps.slice(0, 3),
      fixes: g.fixes,
      layer: null,
      short:
        missing.some((m) => m.includes("pings are blocked")) && !missing.includes("DNS")
          ? "Pings blocked"
          : "Not measured",
      evidence: null,
      impact: true,
    };
  }
  return {
    headline: "Nothing to fix.",
    meaning: `${prefix}${goodLine(r, acts)}`,
    tone: "green",
    steps: [],
    fixes: d.fixes.filter((f) => f === "run-speed-test" || f === "open-site-wont-load"),
    layer: null,
    short: "Nothing to fix",
    evidence: null,
    impact: true,
  };
}

/** "Strong", "Fair", "Weak" for the signal tile. */
function signalWord(t: Tone): string {
  return t === "green" ? "Strong" : t === "orange" ? "Fair" : t === "red" ? "Weak" : "Not measured";
}

const ACTIVITY_ICON = { video: "video", gaming: "game", streaming: "play", downloads: "down" } as const;

/** Everything the Overview picture shows, from the readings, the layers and the last minutes. */
function overviewSpec(
  r: Readings,
  v: ImpactVerdict,
  meaning: string,
  layers: Item[],
  path: MainModel["path"],
  acts: Activity[],
  history: HistoryPoint[],
  scales: NonNullable<BuildOptions["scales"]>,
): OverviewSpec {
  const layer = (id: LayerId) => layers.find((l) => l.id === `layer-${id}`)!;
  const limits = (id: LayerId) => {
    const l = layer(id);
    return !l.quiet && (l.tone === "orange" || l.tone === "red");
  };
  const num = (sub: string | undefined) => splitUnit(sub ?? "–");
  const wifi = layer("wifi");
  const usingWifi = onWifi(r);
  const [wv, wu] = usingWifi ? num(wifi.subtitle) : [wifi.subtitle ?? "–", undefined];
  const pingTile = (id: LayerId, labelText: string): Tile => {
    const l = layer(id);
    const [value, unit] = num(l.subtitle);
    const hero = id === "router" ? routerTones(r).ping : id === "internet" ? internetTones(r).ping : dnsToneOf(r);
    return {
      label: labelText,
      value,
      unit,
      word: qualityWord(l, limits(id)),
      focus: limits(id),
      // The number in the accent only when the number itself is out of range (not when, say, the router's
      // bufferbloat limits you while its ping is good).
      valueFocus: limits(id) && (hero === "orange" || hero === "red"),
    };
  };
  const speed = networkSpeedTest(r);
  const tiles: Tile[] = [
    {
      label: "Wi-Fi",
      value: wv,
      unit: wu,
      word: usingWifi ? (limits("wifi") && wifi.word ? wifi.word : signalWord(wifiTones(r).rssi)) : undefined,
      focus: limits("wifi"),
      valueFocus: limits("wifi") && usingWifi && ["orange", "red"].includes(wifiTones(r).rssi),
    },
    pingTile("router", "Router"),
    pingTile("internet", "Internet"),
    pingTile("dns", "DNS"),
    speed && speed.downloadMbps !== null
      ? {
          label: "Speed",
          value: `${fmtSpeed(speed.downloadMbps)}/${fmtSpeed(speed.uploadMbps)}`,
          word: "Mbps down/up",
        }
      : { label: "Speed", value: "–", word: "Run a test" },
  ];
  const line = (m: MetricId) => runningMedian(history.map((h) => h.values[m] ?? null));
  const rows = glanceRows(r, layers, history, scales);
  const trafficSeries: Series[] = [
    { label: "Down", values: line("trafficIn"), cls: "s-ink" },
    { label: "Up", values: line("trafficOut"), cls: "s-sub", dash: "4 3" },
  ];
  const trafficValues = trafficSeries.flatMap((x) => x.values);
  const t = r.traffic;
  return {
    tone: v.tone,
    headline: v.headline,
    meaning,
    tiles,
    rows,
    traffic: {
      series: trafficSeries,
      range: scales.traffic ?? SCALES.traffic[fittingStep(SCALES.traffic, trafficValues)],
      title: "This Mac's traffic",
      now:
        t && t.inMbps !== null && t.outMbps !== null
          ? `${fmtSpeed(t.inMbps)} Mbps down, ${fmtSpeed(t.outMbps)} Mbps up`
          : "measuring",
    },
    path,
    activities: acts.map((a): ListRowSpec => ({
      icon: ACTIVITY_ICON[a.id],
      title: a.label,
      sub: a.reason,
      status: a.text,
      accent: a.verdict === "may-stutter" || a.verdict === "limited",
      progress: a.verdict === "unknown" ? 0 : 1,
    })),
  };
}

/** The at-a-glance rows: label, calm value, mini trend; grouped by layer in packet order. */
export function glanceRows(
  r: Readings,
  layers: Item[],
  history: HistoryPoint[],
  scales: NonNullable<BuildOptions["scales"]>,
): GlanceRow[] {
  const layer = (id: LayerId) => layers.find((l) => l.id === `layer-${id}`);
  const limits = (id: LayerId) => {
    const l = layer(id);
    return Boolean(l && !l.quiet && (l.tone === "orange" || l.tone === "red"));
  };
  // The key numbers as the list rows and the tiles show them (one displayed snapshot).
  const shownSub = (id: LayerId, own: string) => layer(id)?.subtitle ?? own;
  const line = (m: MetricId) => runningMedian(history.map((h) => h.values[m] ?? null));
  const range = (m: MetricId, values: (number | null)[]) => scales[m] ?? SCALES[m][fittingStep(SCALES[m], values)];
  const row = (group: string, id: LayerId, labelText: string, m: MetricId, value: string, tone: Tone | undefined) => {
    const values = line(m);
    return {
      group,
      label: labelText,
      value,
      values,
      range: range(m, values),
      focus: limits(id) && (tone === "orange" || tone === "red"),
    };
  };
  const rows: GlanceRow[] = [];
  if (onWifi(r) && r.wifi) {
    const w = { ...r.wifi, noise: validNoise(r.wifi.rssi, r.wifi.noise) };
    const t = wifiTones(r);
    const s = snr(w.rssi, w.noise);
    rows.push(
      row("Wi-Fi", "wifi", "Link rate", "linkRate", w.txRate !== null ? `${fmtNum(w.txRate)} Mbps` : "–", t.linkRate),
      row("Wi-Fi", "wifi", "SNR", "snr", s !== null ? `${s} dB` : "–", t.snr),
      row("Wi-Fi", "wifi", "Signal", "rssi", shownSub("wifi", dbm(w.rssi)), t.rssi),
      row("Wi-Fi", "wifi", "Noise", "noise", dbm(w.noise), t.noise),
    );
  }
  const rt = routerTones(r);
  const silent = (p: Readings["router"]) => p?.received === 0;
  rows.push(
    row(
      "Router",
      "router",
      "Ping",
      "routerPing",
      shownSub("router", silent(r.router) ? "No answer" : ms(r.router?.avg)),
      rt.ping,
    ),
    row("Router", "router", "Jitter", "routerJitter", silent(r.router) ? "–" : ms(r.router?.jitter), rt.jitter),
    row("Router", "router", "Loss", "routerLoss", r.router ? pct(r.router.lossPct) : "–", rt.loss),
  );
  const it = internetTones(r);
  rows.push(
    row(
      "Internet",
      "internet",
      "Ping",
      "internetPing",
      shownSub("internet", silent(r.internet) ? "No answer" : ms(r.internet?.avg)),
      it.ping,
    ),
    row(
      "Internet",
      "internet",
      "Jitter",
      "internetJitter",
      silent(r.internet) ? "–" : ms(r.internet?.jitter),
      it.jitter,
    ),
    row("Internet", "internet", "Loss", "internetLoss", r.internet ? pct(r.internet.lossPct) : "–", it.loss),
  );
  rows.push(
    row(
      "DNS",
      "dns",
      "Lookup",
      "dnsLookup",
      shownSub("dns", r.dns?.failed ? "Failed" : ms(r.dns?.lookupMs)),
      dnsToneOf(r),
    ),
  );
  return rows;
}

/** Mbps in tiles: whole from 10, one decimal below (0 stays 0). */
const fmtSpeed = (v: number | null) =>
  v === null ? "–" : v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);

/** The quality of a layer in one word, for the Overview: what goes well as clearly as what doesn't. */
function qualityWord(l: Item, limiting: boolean): string {
  if (l.tone === "grey") return l.value === "Off" || l.value === "Not in use" ? l.value : "Not measured";
  // What is actually wrong ("Lags", "Packet loss"), never a bare "Problem" under a good number.
  if (limiting && l.word && (l.tone === "red" || l.tone === "orange")) return l.word;
  if (l.tone === "red") return "Problem";
  if (l.tone === "orange") return limiting ? "Limits you" : "Fine";
  if (l.tone === "blue") return "Fine";
  return "Good";
}

function verdictItem(
  r: Readings,
  d: Diagnosis,
  v: ImpactVerdict,
  layers: Item[],
  path: MainModel["path"],
  chart: ChartWriter,
  acts: Activity[],
  banners: Item[],
  history: HistoryPoint[] = [],
  scales: BuildOptions["scales"] = {},
  heldNumbers = false,
): Item {
  let meaning = v.meaning;
  // No Wi-Fi readings doesn't hide what else limits you.
  const degraded = layers.filter((l) => (l.tone === "orange" || l.tone === "red") && !l.quiet);
  if (d.state === "wifi-unavailable" && degraded.length > 0) {
    const list = degraded.map((l) => `${l.title} (${l.tag})`).join(" and ");
    meaning = `${meaning} Also, ${list} ${degraded.length === 1 ? "is" : "are"} outside the good range.`;
  }
  const steps = v.steps.filter((s) => s !== "Nothing to do.");
  // The Overview as a stack of modest images (verdict and tiles, the at-a-glance rows, traffic, path, activities):
  // each changes at once with the problem (tones, verdict, scales), its numbers and lines at most every 10 s.
  const spec = overviewSpec(r, v, meaning, layers, path, acts, history, scales ?? {});
  const lineKey = (sr: Series[], range: [number, number], h: number) =>
    sr.map((x) => quantizeLine(x.values, range, OVERVIEW_W - 94, h)).join("/");
  // One shared snapshot for every Overview image: the look (tones, the verdict's level and cause, scales)
  // rebuilds them all at once; the numbers advance together, at most every 10 s. So the headline's number and
  // the rows below it never disagree.
  const shared: ChartKeys = {
    coarse: JSON.stringify([
      v.tone,
      v.short,
      acts.map((a) => [a.id, a.verdict, a.cause]),
      // The tiles' numbers are already held (BuildOptions.holdNumbers): drawn at once, like the list rows.
      spec.tiles.map((t) => [t.focus, t.valueFocus, t.word, ...(heldNumbers ? [t.value, t.unit] : [])]),
      spec.rows.map((x) => [x.label, x.range, x.focus, plotted(x.values) >= 2]),
      spec.traffic.range,
      spec.traffic.series.map((x) => plotted(x.values) >= 2),
      path.nodes.map((n) => [n.kind, n.label, n.tone]),
      path.highlight,
      path.tunnel,
    ]),
    fine: [
      v.headline,
      meaning,
      spec.tiles.map((t) => t.value).join("|"),
      spec.rows.map((x) => `${x.value}:${quantizeLine(x.values, x.range, SPARK_W, GLANCE_ROW_H - 10)}`).join("/"),
      `${lineKey(spec.traffic.series, spec.traffic.range, 70)}#${spec.traffic.now}`,
      path.nodes.map((n) => n.value).join("|"),
      spec.activities.map((a) => a.sub).join("|"),
    ].join("#"),
  };
  const images = overviewParts(spec).map((p) => `![${mdText(p.alt)}](${chart(`overview-${p.id}`, p.svg, shared)})`);
  // Banners (VPN, hotspot, names hidden, Ethernet, login page) as quiet notes under the steps.
  const notes = banners
    .filter((b) => b.id !== "banner-ethernet" || !v.meaning.startsWith("On Ethernet"))
    // The VPN has its own line (the caveat above).
    .filter((b) => b.id !== "banner-vpn")
    .map((b) => `${b.title}: ${mdText(b.value)}.`);
  // The pictures first, all text below them. No metadata table: the pictures carry it.
  const md = [
    ...images,
    ...(vpnCaveat(r) ? [mdText(vpnCaveat(r)!.text)] : []),
    ...(steps.length ? ["**What to do**", steps.map((s, i) => `${i + 1}. ${s}`).join("\n")] : []),
    ...(notes.length ? [notes.join("  \n")] : []),
    SEARCH_HINT,
  ].join("\n\n");
  // Every fix from the verdict, then the banners' own (Show Network Name, Open Login Page).
  const fixes = [...new Set([...v.fixes, ...banners.flatMap((b) => b.fixes)])];
  return {
    id: "verdict",
    title: v.short,
    value: "",
    copyValue: v.headline,
    tone: v.tone,
    tag: undefined,
    icon: "verdict",
    markdown: md,
    metadata: [],
    fixes,
    links: [],
    aiContext: `Verdict: ${v.headline} ${meaning}`,
    meaning,
    aiCheck: aiCheck(r, "verdict", v.headline),
  };
}

/** "10.8 / 11.6 / 13.1 ms": the unit once, so it fits a metadata row. */
const minMax = (p: { min: number | null; avg: number | null; max: number | null }) =>
  p.min === null || p.avg === null || p.max === null
    ? "–"
    : minus(`${fmtNum(p.min)} / ${fmtNum(p.avg)} / ${fmtNum(p.max)} ms`);

/** So people find the website check. */
export const SEARCH_HINT = "One website won't load? Type it in the search bar.";

/** Signal, router ping, internet ping and DNS: the four numbers of the menu bar. */
export function keyNumbers(r: Readings): MetaRow[] {
  const wifi = wifiTones(r);
  const router = routerTones(r);
  const internet = internetTones(r);
  const usingWifi = onWifi(r);
  return [
    {
      label: "Signal",
      text: usingWifi ? dbm(r.wifi?.rssi) : wifiUnavailable(r) ? "–" : r.wifi?.powerOn === false ? "Off" : "Not in use",
      tone: usingWifi ? wifi.rssi : "grey",
    },
    { label: "Router ping", text: r.router?.received === 0 ? "No answer" : ms(r.router?.avg), tone: router.ping },
    {
      label: "Internet ping",
      text: r.internet?.received === 0 ? "No answer" : ms(r.internet?.avg),
      tone: internet.ping,
    },
    {
      label: "DNS lookup",
      text: r.dns?.failed ? "Failed" : ms(r.dns?.lookupMs),
      tone: dnsToneOf(r),
    },
    // Loss and jitter only when they are part of the story (not good, measured).
    ...(r.internet && internet.loss !== "green" && internet.loss !== "grey"
      ? [{ label: "Internet loss", text: pct(r.internet.lossPct), tone: internet.loss }]
      : []),
    ...(r.internet && internet.jitter !== "green" && internet.jitter !== "grey"
      ? [{ label: "Internet jitter", text: ms(r.internet.jitter), tone: internet.jitter }]
      : []),
    ...(r.router && r.router.received > 0 && router.loss !== "green" && router.loss !== "grey"
      ? [{ label: "Router loss", text: pct(r.router.lossPct), tone: router.loss }]
      : []),
    ...(recentSpeedTest(r) && rateGrade(recentSpeedTest(r)!.grade) === "red" && extraUnderLoad(r)
      ? [{ label: "Lag under load", text: extraUnderLoad(r), tone: "red" as Tone }]
      : []),
    ...(r.router && r.router.received > 0 && router.jitter !== "green" && router.jitter !== "grey"
      ? [{ label: "Router jitter", text: ms(r.router.jitter), tone: router.jitter }]
      : []),
    // The reading behind a Wi-Fi verdict: noise (interference) and the link rate (slow link).
    ...(usingWifi && (wifi.noise === "orange" || wifi.noise === "red")
      ? [{ label: "Noise", text: dbm(validNoise(r.wifi?.rssi ?? null, r.wifi?.noise ?? null)), tone: wifi.noise }]
      : []),
    ...(usingWifi && r.wifi?.txRate != null && (wifi.linkRate === "orange" || wifi.linkRate === "red")
      ? [{ label: "Link rate", text: `${fmtNum(r.wifi.txRate)} Mbps`, tone: wifi.linkRate }]
      : []),
    // A slow line from this network's recent speed test.
    ...slowSpeedRow(r),
  ];
}

function slowSpeedRow(r: Readings): MetaRow[] {
  const s = recentSpeedTest(r);
  if (!s) return [];
  const tone = worst(rateDownload(s.downloadMbps), rateUpload(s.uploadMbps));
  return tone === "red" || tone === "orange"
    ? [{ label: "Last speed test", text: `${mbps(s.downloadMbps).replace(" Mbps", "")} / ${mbps(s.uploadMbps)}`, tone }]
    : [];
}

type Mk = (i: ItemInput) => Item;

/** The internet doesn't answer and the web check failed: DNS and the rest can't work either. */
const internetDown = (r: Readings) => r.internet?.received === 0 && r.captive !== null && r.captive?.checked === false;

/**
 * Rows for problems the verdict finds outside the ping readings, so the layer the path card blames says so too:
 * lag under load (bufferbloat, Router), a login page and a slow line from the speed test (Internet).
 */
function verdictRows(r: Readings, mk: Mk, layer: "router" | "internet"): Item[] {
  const s = recentSpeedTest(r);
  const rows: Item[] = [];
  // Grade C (orange) too: the verdict names calls that may stutter, so the Router tile must not read "Good".
  const gradeTone = s ? rateGrade(s.grade) : undefined;
  if (layer === "router" && s && (gradeTone === "red" || gradeTone === "orange")) {
    const lag =
      s.idleMs !== null && s.loadedMs !== null ? `+${Math.round(Math.max(0, s.loadedMs - s.idleMs))} ms` : "–";
    rows.push(
      mk({
        id: "under-load",
        title: "Lag under load",
        value: lag,
        tone: gradeTone,
        tag: lag === "–" ? `Grade ${s.grade}` : `Lag ${lag}`,
        icon: "router",
        explain: {
          what: `How much longer packets wait while the line is busy, from your last speed test on this network (bufferbloat grade ${s.grade}).`,
          rule: "Under 60 ms extra (grade B or better) goes unnoticed; from 200 ms (grade D or F) calls and games break up while something downloads.",
          why: `Packets waited ${lag} longer while the test downloaded and uploaded.`,
          cause: "An overfull queue in the router or modem: when the line is busy, every packet waits behind it.",
          steps: [...SQM_STEPS],
          fixes: ["open-router-admin", "run-speed-test"],
        },
      }),
    );
  }
  if (layer === "internet" && r.captive?.portal) {
    rows.push(
      mk({
        id: "login-page",
        title: "Login page",
        value: "Needed",
        tone: "red",
        tag: "Login page",
        icon: "globe",
        explain: {
          what: "Whether this network shows a login page (hotels, trains, airports) before it lets traffic through.",
          why: "A test page answered with a login page instead of its usual answer.",
          cause: "The network waits for you to log in or accept its terms.",
          steps: ["Open the login page and log in or accept the terms."],
          fixes: ["open-login-page"],
        },
      }),
    );
  }
  const down = rateDownload(s?.downloadMbps ?? null);
  const up = rateUpload(s?.uploadMbps ?? null);
  const limits = (t: Tone) => t === "orange" || t === "red";
  if (layer === "internet" && s && (limits(down) || limits(up))) {
    rows.push(
      mk({
        id: "line-speed",
        title: "Speed",
        value: `${mbps(s.downloadMbps)} down, ${mbps(s.uploadMbps)} up`,
        tone: worst(down, up) === "red" ? "red" : "orange",
        tag: `Speed ${mbps(limits(down) ? s.downloadMbps : s.uploadMbps)}`,
        icon: "globe",
        explain: {
          what: "Download and upload speed from your last speed test on this network (the last hour).",
          rule: "From 25 Mbps down and 3 up nothing everyday is limited (4K needs about 15, an HD call about 3 up); under that 4K, several streams or video calls suffer.",
          why: `The test measured ${mbps(s.downloadMbps)} down and ${mbps(s.uploadMbps)} up.`,
          cause: "The plan's speed, a busy line, or something else downloading during the test.",
          steps: [...SLOW_DOWNLOAD_STEPS],
          fixes: ["run-speed-test", "copy-support-report"],
        },
      }),
    );
  }
  return rows;
}

function connectionItems(r: Readings, mk: Mk): Item[] {
  const w = r.wifi!;
  const name = networkName(r);
  const auth = r.names?.authorization ?? "notDetermined";
  const items: Item[] = [];
  items.push(
    mk({
      id: "network",
      title: "Network",
      value: name ?? "Name hidden",
      tone: name ? undefined : "grey",
      tag: name ? undefined : "Hidden",
      icon: "wifi",
      explain: {
        what: name
          ? "The name of the Wi-Fi network you are connected to."
          : "macOS only tells apps the network name when they may use Location, because the names of nearby networks reveal where you are.",
        why: name ? undefined : "The name couldn't be read without Location access.",
        cause:
          auth === "denied"
            ? "Location access for Wi-Fi Status is turned off in System Settings."
            : "Wi-Fi Status hasn't asked for Location access yet.",
        steps:
          auth === "denied"
            ? ["Open System Settings, then Privacy & Security, then Location Services.", "Turn on Wi-Fi Status."]
            : [
                "Choose Show Network Name (⌘K).",
                "macOS asks whether Wi-Fi Status may use your location: choose Allow. It is used only for network names.",
              ],
        fixes: auth === "denied" ? ["open-location-settings"] : ["grant-location"],
      },
      metadata: [
        { label: "Security", text: w.security ?? "–" },
        { label: "Location access", text: authLabel(auth) },
        ...(w.countryCode ? [{ label: "Country code", text: w.countryCode }] : []),
      ],
    }),
  );
  items.push(
    mk({
      id: "band",
      title: "Band",
      value: w.band ? `${w.band} GHz` : "–",
      icon: "wifi",
      explain: {
        what:
          w.band === "2.4"
            ? "2.4 GHz reaches further through walls but is slower and more crowded. When you are near the router, 5 or 6 GHz is faster."
            : w.band === "6"
              ? "6 GHz is the newest band: very fast and uncrowded, with shorter range."
              : "5 GHz is fast and less crowded than 2.4 GHz, with somewhat shorter range.",
      },
    }),
  );
  const standard = wifiStandard(w.phyMode, w.band);
  items.push(
    mk({
      id: "standard",
      title: "Wi-Fi Standard",
      value: standard ? `${standard} (${w.phyMode})` : (w.phyMode ?? "–"),
      icon: "wifi",
      explain: {
        what: "The Wi-Fi generation your Mac and the router agreed on. Wi-Fi 5 or newer is needed for fast speeds; Wi-Fi 4 or older limits the link rate.",
      },
    }),
  );
  const crowd = r.networksOnChannel;
  const crowdTone = rateChannelCrowding(crowd);
  items.push(
    mk({
      id: "channel",
      title: "Channel",
      value: `${w.channel ?? "–"}`,
      // Crowding alone limits nothing measurable: information. Noise and signal-to-noise carry the impact.
      tone: undefined,
      tag: crowd === null ? undefined : crowdTone === "green" ? `${crowd} nearby` : `${crowd} networks`,
      icon: "wifi",
      explain: {
        what: `The radio channel and its width. Wider channels (80 or 160 MHz) are faster; networks on the same channel take turns.${
          crowd !== null
            ? ` ${crowd === 1 ? "1 other network overlaps" : `${crowd} other networks overlap`} this channel (counting those stronger than −80 dBm).`
            : ""
        }`,
        rule: `${THRESHOLDS.crowdedChannel} or more other networks on your channel (stronger than −80 dBm) is crowded.`,
        why:
          crowd !== null
            ? `${crowd} other network${crowd === 1 ? "" : "s"} share${crowd === 1 ? "s" : ""} your channel, so they take turns with yours.`
            : undefined,
        cause: "Neighbors' routers picked the same channel, often the default one.",
        steps: [
          "Check Nearby Networks. Only if it recommends a clearly freer channel, set that channel in your router; otherwise leave the channel on Auto.",
        ],
        fixes: ["open-channel-scan", "open-router-admin"],
      },
    }),
  );
  const bssid = r.names?.bssid ?? w.bssid;
  items.push(
    mk({
      id: "access-point",
      title: "Access Point",
      value: bssid ?? "Hidden",
      tone: bssid ? undefined : "grey",
      tag: bssid ? undefined : "Hidden",
      icon: "router",
      explain: {
        what: "The hardware address of the router or mesh unit you are connected to. On a mesh system it changes when your Mac switches units; it needs Location access, like the network name.",
        why: bssid ? undefined : "The access point couldn't be read without Location access.",
        cause: "Location access is not allowed for Wi-Fi Status.",
        steps: ["Choose Show Network Name (⌘K) and allow Location access."],
        fixes: auth === "denied" ? ["open-location-settings"] : ["grant-location"],
      },
    }),
  );
  return items;
}

function signalItems(r: Readings, mk: Mk): Item[] {
  // Some Macs report a bogus noise value (0, positive, above the signal): then noise and SNR are unavailable.
  const w = { ...r.wifi!, noise: validNoise(r.wifi!.rssi, r.wifi!.noise) };
  const t = wifiTones(r);
  const s = snr(w.rssi, w.noise);
  const internetDown = networkDownload(r);
  return [
    mk({
      id: "link-rate",
      title: "Link Rate",
      value: w.txRate !== null ? `${fmtNum(w.txRate)} Mbps` : "–",
      tone: t.linkRate,
      icon: "signal",
      explain: {
        what: "How fast your Mac and the router talk to each other over the air. Your downloads can't be faster than this, and a Wi-Fi link carries roughly two thirds of its link rate in practice.",
        rule:
          internetDown !== null
            ? `Fine from 1.5 times your internet's ${fmtNum(internetDown)} Mbps (last speed test here), since a link carries about two thirds of its rate; a problem only below it, when the Wi-Fi is the bottleneck.`
            : `Fine from 100 Mbps; a problem only under a quarter of the about ${expectedLinkRate(w.phyMode, w.channelWidth) ?? "?"} Mbps this ${w.phyMode ?? "?"} link at ${w.channelWidth ?? "?"} MHz allows, with a weak signal. Run a speed test to compare it with your internet.`,
        why:
          internetDown !== null && (w.txRate ?? 0) < internetDown
            ? `The link runs at ${fmtNum(w.txRate ?? 0)} Mbps, less than the ${fmtNum(internetDown)} Mbps your internet delivers.`
            : `The link runs at ${fmtNum(w.txRate ?? 0)} Mbps.`,
        cause:
          t.rssi === "green"
            ? // The rating already allows for the standard and width, so those aren't the cause.
              "The signal is strong, so interference, a busy channel or a rate the router forces down is the likely cause."
            : "A weak or noisy signal makes the Mac fall back to slower, sturdier transmission.",
        steps:
          t.rssi === "green"
            ? [
                w.band === "2.4"
                  ? "In the router's admin page, turn on Wi-Fi 4 (802.11n) or newer."
                  : "In the router's admin page, turn on Wi-Fi 5 (802.11ac) or newer.",
                "Set the channel width to Auto on 5 GHz (20 MHz on 2.4 GHz, as Apple recommends).",
                "Turn Wi-Fi off and on.",
              ]
            : ["Move closer to the router.", "Use Find a Better Spot to walk to a stronger signal."],
        fixes: t.rssi === "green" ? ["open-router-admin", "restart-wifi"] : ["open-radar", "restart-wifi"],
      },
      metadata: [
        { label: "Link rate", text: `${w.txRate ?? "–"} Mbps` },
        { label: "Standard", text: w.phyMode ?? "–" },
        { label: "Channel width", text: w.channelWidth ? `${w.channelWidth} MHz` : "–" },
      ],
    }),
    mk({
      id: "snr",
      title: "Signal-to-Noise",
      value: s !== null ? `${s} dB` : "–",
      tone: t.snr,
      icon: "signal",
      explain: {
        what: "How far the router's signal stands out above the background noise. This, more than the signal alone, decides how fast and reliable Wi-Fi is.",
        rule: "Good is 25 dB or more; under 15 dB is a problem.",
        why: `Signal ${dbm(w.rssi)} minus noise ${dbm(w.noise)} leaves ${s} dB.`,
        cause:
          t.noise !== "green"
            ? "Strong background noise from other devices or networks."
            : "The router's signal is weak where you are.",
        steps: [
          "Move closer to the router, or away from walls, metal and furniture.",
          "Check Nearby Networks if the noise is high.",
        ],
        fixes: ["open-radar", "open-channel-scan"],
      },
      metadata: [
        { label: "Signal", text: dbm(w.rssi) },
        { label: "Noise", text: dbm(w.noise) },
      ],
    }),
    mk({
      id: "rssi",
      title: "Signal",
      value: dbm(w.rssi),
      tone: t.rssi,
      icon: "signal",
      explain: {
        what: "How strongly your Mac hears the router, in dBm. Closer to zero is stronger: −40 is excellent, −70 is weak, −80 barely works.",
        rule: "Good is −60 dBm or stronger; weaker than −67 dBm is a problem (where calls start to suffer). A Mac only looks for a better access point below −75 dBm.",
        why: `The router reaches your Mac at ${dbm(w.rssi)}.`,
        cause: "Distance, walls, floors or metal between you and the router.",
        steps: [
          "Move closer to the router, or away from walls, metal and furniture.",
          "On a mesh system, check you are on the nearest unit.",
          w.band === "2.4"
            ? "If you're within one or two rooms of the router, move closer so your Mac can use 5 GHz (faster, shorter range). Only if your router lists 5 GHz as a separate network, join that one."
            : "Use Find a Better Spot to walk to a stronger signal.",
        ],
        fixes: ["open-radar", "restart-wifi"],
      },
    }),
    mk({
      id: "noise",
      title: "Noise",
      value: dbm(w.noise),
      tone: t.noise,
      icon: "signal",
      explain: {
        what: "Background radio noise on your channel, in dBm. Lower (more negative) is better; −90 is quiet.",
        rule: "Good is −90 dBm or quieter; louder than −80 dBm is a problem.",
        why: `The noise on your channel is ${dbm(w.noise)}.`,
        cause:
          "On 2.4 GHz: microwaves, Bluetooth, baby monitors and cordless phones. On any band: many neighboring networks on the same channel.",
        steps: [
          "Check Nearby Networks. Only if it recommends a clearly freer channel, set that channel in your router; otherwise leave the channel on Auto.",
          "Move the router away from other electronics.",
        ],
        fixes: ["open-channel-scan", "open-router-admin"],
      },
    }),
  ];
}

function authLabel(auth: string): string {
  return auth === "authorized"
    ? "Allowed"
    : auth === "denied"
      ? "Denied"
      : auth === "restricted"
        ? "Restricted"
        : "Not asked yet";
}

function routerItems(r: Readings, mk: Mk): Item[] {
  const t = routerTones(r);
  const p = r.router;
  const unreliableWhy = r.internet?.avg
    ? `The internet (${ms(r.internet.avg)}) answers faster than the router (${ms(p?.avg)}), so traffic through the router is fine. Either the router answers pings to itself at low priority, or your Mac's Wi-Fi briefly switches channels for AirDrop or AirPlay, which delays a few pings.`
    : "";
  const pingMeta = p
    ? [
        { label: "Target", text: p.target },
        { label: "Min / avg / max", text: minMax(p) },
        { label: "Jitter", text: ms(p.jitter) },
      ]
    : [];
  const routerSteps = [
    "Unplug the router for 10 to 30 seconds, plug it back in and wait until its lights settle (never while it is updating its firmware).",
    "If it keeps happening, the router may be overloaded (too many devices) or old.",
  ];
  const reachable = p && p.received > 0;
  // The router's own ping tone (contradiction rule and blocked pings applied): blue when the internet answers
  // through it, grey when nothing answered at all (pings blocked or not measured), red only otherwise.
  const silentTone = routerTones(r).ping;
  return [
    mk({
      id: "router-address",
      title: "Address",
      value: r.route.gateway ?? "No router",
      // Plain information while the router answers; red when there is none or it doesn't answer, unless the
      // internet answers through it (the router just ignores pings to itself: information, C4).
      tone: !r.route.gateway
        ? "red"
        : p && !reachable
          ? silentTone === "blue"
            ? "blue"
            : silentTone === "grey"
              ? undefined
              : "red"
          : undefined,
      tag: !r.route.gateway ? "None" : p && !reachable && silentTone === "red" ? "No answer" : undefined,
      icon: "router",
      explain: {
        what: "Your router's address on the local network: everything you send to the internet goes through it.",
        why: !r.route.gateway ? "Your Mac has no router (no default route)." : "The router doesn't answer pings.",
        cause: !r.route.gateway
          ? "Not connected to a network, or the network didn't give your Mac an address."
          : "Some routers never answer pings. If websites load, ignore this.",
        steps: onWifi(r)
          ? ["Turn Wi-Fi off and on.", "Renew the address from the router."]
          : ["Renew the address from the router.", "Unplug the cable and plug it back in."],
        fixes: onWifi(r) ? ["restart-wifi", "renew-dhcp"] : ["renew-dhcp"],
      },
      metadata: [
        { label: "Router", text: r.route.gateway ?? "–" },
        { label: "Interface", text: r.route.interface ?? "–" },
        ...(r.gatewayMac ? [{ label: "Hardware address", text: r.gatewayMac }] : []),
      ],
      // IPv4 only: an IPv6 or scoped gateway makes no working URL.
      links:
        r.route.gateway && IPV4.test(r.route.gateway)
          ? [{ title: "Open Router Admin Page", url: `http://${r.route.gateway}` }]
          : [],
    }),
    mk({
      id: "router-ping",
      title: "Ping",
      value: p?.received === 0 ? "No answer" : ms(p?.avg),
      copyValue: ms(p?.avg),
      tone: t.ping,
      tag: t.ping === "blue" ? "Unreliable" : undefined,
      icon: "router",
      explain: {
        what: "How long the router takes to answer, averaged over 10 pings. This is the local part of every request.",
        rule: "Good is under 20 ms; over 50 ms slows everything that passes the router.",
        why: t.ping === "blue" ? unreliableWhy : `The router answers in ${ms(p?.avg)} on average.`,
        cause:
          t.ping === "blue"
            ? "Normal behavior of many routers."
            : onWifi(r)
              ? "A busy or overloaded router, or a weak Wi-Fi link (check the signal)."
              : "A busy or overloaded router, or a faulty cable or port.",
        steps: t.ping === "blue" ? ["Nothing to do."] : routerSteps,
        fixes: t.ping === "blue" ? [] : onWifi(r) ? ["open-router-admin", "restart-wifi"] : ["open-router-admin"],
      },
      metadata: pingMeta,
    }),
    mk({
      id: "router-jitter",
      title: "Jitter",
      value: ms(p?.jitter),
      tone: t.jitter,
      tag: t.jitter === "blue" ? "Unreliable" : undefined,
      icon: "router",
      explain: {
        what: "How much the router's answer time jumps between pings. High jitter makes calls choppy even when the average is fine.",
        rule: "Good is under 10 ms; over 30 ms makes calls and games stutter.",
        why: t.jitter === "blue" ? unreliableWhy : `Answer times vary by ${ms(p?.jitter)} from one ping to the next.`,
        cause:
          t.jitter === "blue"
            ? "Normal behavior of many routers."
            : onWifi(r)
              ? "Wi-Fi interference or a busy router."
              : "A busy router, or a faulty cable or port.",
        steps:
          t.jitter === "blue"
            ? ["Nothing to do."]
            : onWifi(r)
              ? ["Check Nearby Networks.", ...routerSteps]
              : routerSteps,
        fixes:
          t.jitter === "blue" ? [] : onWifi(r) ? ["open-channel-scan", "open-router-admin"] : ["open-router-admin"],
      },
      metadata: pingMeta,
    }),
    mk({
      id: "router-loss",
      title: "Packet Loss",
      value: pct(p?.lossPct),
      tone: t.loss,
      tag: t.loss === "blue" ? "Unreliable" : undefined,
      icon: "router",
      explain: {
        what: "The share of pings to the router that got no answer.",
        rule: "Good is no lost ping; 1 lost in 10 is a warning, 2 or more a problem.",
        why:
          t.loss === "blue"
            ? "The router skipped some pings to itself, but no ping to the internet (through the router) was lost. Routers drop pings to themselves when busy; your traffic isn't affected."
            : `${p ? p.sent - p.received : 0} of ${p?.sent ?? 0} pings got no answer.`,
        cause:
          t.loss === "blue"
            ? "Normal behavior of many routers."
            : onWifi(r)
              ? "A weak signal, interference, or an overloaded router."
              : "An overloaded router, or a faulty cable or port.",
        steps:
          t.loss === "blue"
            ? ["Nothing to do."]
            : onWifi(r)
              ? ["Check the Wi-Fi signal above.", ...routerSteps]
              : ["Try another cable or router port.", ...routerSteps],
        fixes: t.loss === "blue" ? [] : onWifi(r) ? ["open-router-admin", "restart-wifi"] : ["open-router-admin"],
      },
      metadata: pingMeta,
    }),
  ];
}

function internetItems(r: Readings, mk: Mk): Item[] {
  const t = internetTones(r);
  const p = r.internet;
  const down = p?.received === 0;
  const meta = p
    ? [
        { label: "Target", text: p.target },
        { label: "Min / avg / max", text: minMax(p) },
      ]
    : [];
  const router = routerTones(r);
  const routerFine = router.unreliable || ![router.ping, router.jitter, router.loss].includes("red");
  const hotspot = isHotspot(r);
  // What goes wrong, in the words of the reading: no answer, lost packets, or delay.
  const what = down ? "the break" : t.loss !== "green" && t.ping === "green" ? "the loss" : "the delay";
  const cause = vpnCarriesInternet(r)
    ? `${r.vpn?.name ?? "The VPN"} sends all traffic on a detour.`
    : hotspot
      ? `The phone answers, so ${what} is in its mobile connection: the signal or the carrier.`
      : routerFine && r.router && r.router.received > 0
        ? `The router answers fine, so ${what} is beyond it: the modem, the line or the provider.`
        : routerFine
          ? `${what[0].toUpperCase()}${what.slice(1)} is beyond your Mac: the router, the modem, the line or the provider.`
          : "The router is slow too: fix that first.";
  const steps = !routerFine
    ? ["Fix the router first (see Router above)."]
    : hotspot
      ? [
          "Move the phone where it gets a better mobile signal (near a window, higher up).",
          "Turn airplane mode on and off on the phone.",
        ]
      : [RESTART_MODEM, "Check your provider's status page.", "If it continues, call the provider with the report."];
  return [
    mk({
      id: "internet-ping",
      title: "Ping",
      value: down ? "No answer" : ms(p?.avg),
      tone: t.ping,
      icon: "globe",
      explain: {
        what: `How long a server on the internet (${p?.target ?? "1.1.1.1"}) takes to answer, through your router and provider. This is the delay you feel in calls and games.`,
        rule: "Good is under 50 ms; fast games feel it from 50 ms and lag over 100 ms.",
        why: down ? "No ping to the internet got an answer." : `The internet answers in ${ms(p?.avg)} on average.`,
        cause: down ? "The internet connection behind the router is down." : cause,
        steps,
        fixes: ["copy-support-report", "run-speed-test"],
      },
      metadata: meta,
    }),
    mk({
      id: "internet-jitter",
      title: "Jitter",
      value: ms(p?.jitter),
      tone: t.jitter,
      icon: "globe",
      explain: {
        what: "How much the internet's answer time jumps between pings. Video calls stutter when this is high.",
        rule: "Good is under 30 ms; calls stutter from 30 ms and break up over 50 ms.",
        why: `Answer times vary by ${ms(p?.jitter)} from one ping to the next.`,
        cause: "A busy line (someone downloading or uploading), bufferbloat, or a congested provider.",
        steps: ["Pause big downloads, backups and cloud syncs.", "Run a speed test and check the bufferbloat grade."],
        fixes: ["run-speed-test"],
      },
      metadata: meta,
    }),
    mk({
      id: "internet-loss",
      title: "Packet Loss",
      value: pct(p?.lossPct),
      tone: t.loss,
      icon: "globe",
      explain: {
        what: "The share of pings to the internet that got no answer. Lost packets cause freezes and retries.",
        rule: "Good is no lost ping; 1 lost in 10 is a warning, 2 or more a problem.",
        why: `${p ? p.sent - p.received : 0} of ${p?.sent ?? 0} pings got no answer.`,
        cause,
        steps,
        fixes: ["copy-support-report"],
      },
      metadata: meta,
    }),
  ];
}

/** DNS that belongs to a VPN, Tailscale or the company network: switching it would break internal names. */
function dnsManaged(r: Readings): boolean {
  return ["Tailscale", "VPN", "Local network"].includes(r.dns?.source.label ?? "");
}

function dnsItems(r: Readings, mk: Mk): Item[] {
  const d = r.dns;
  const tone = dnsToneOf(r);
  return [
    mk({
      id: "dns-source",
      title: "Source",
      value: d ? `${d.source.label}${d.source.server ? ` (${d.source.server})` : ""}` : "–",
      icon: "dns",
      explain: {
        what: 'Who turns website names into addresses for your Mac. "Router assigned" means your provider\'s DNS through the router; a VPN like Tailscale may answer instead.',
      },
    }),
    mk({
      id: "dns-lookup",
      title: "Lookup Time",
      value: d?.failed ? "Failed" : ms(d?.lookupMs),
      tone,
      icon: "dns",
      explain: {
        what: "How long a fresh name lookup takes (a random name, so the resolver has to ask further). Every new website waits for this before it starts loading.",
        rule: "Good is under 100 ms; over 250 ms (or failing) makes every new site start late.",
        why: d?.failed ? "The lookup got no usable answer within 2 seconds." : `A lookup took ${ms(d?.lookupMs)}.`,
        cause: internetDown(r)
          ? "Nothing beyond your router answers, so DNS can't either: fix the connection first."
          : `The DNS server (${d?.source.label === "Router assigned" ? "the one your router hands out" : (d?.source.label ?? "unknown")}) is ${d?.failed ? "not answering" : "slow or overloaded"}.`,
        steps: internetDown(r)
          ? ["Fix the internet connection first (see Internet above)."]
          : dnsManaged(r)
            ? [
                `Your DNS comes from ${d?.source.label}: switching it would break its own names. Check that connection instead.`,
                "Flush the DNS cache.",
              ]
            : [
                "Compare: see Cloudflare and Google in the details.",
                "Switch to the fastest one only if it is clearly faster.",
                "Flush the DNS cache.",
              ],
        fixes: internetDown(r) ? [] : dnsManaged(r) ? ["flush-dns"] : ["switch-dns-fastest", "flush-dns"],
      },
      metadata: [
        ...(d?.compare ?? []).map((c) => ({
          label: `${c.label} ${c.server}`,
          text: c.ms === null ? "no answer" : ms(c.ms),
        })),
      ],
    }),
    mk({
      id: "dns-consistency",
      title: "Same Answer as 8.8.8.8",
      value: d?.consistent === null || d?.consistent === undefined ? "–" : d.consistent ? "Yes" : "No",
      tone: d?.consistent === null || d?.consistent === undefined ? "grey" : d.consistent ? "green" : "orange",
      icon: "dns",
      explain: {
        what: "Whether your DNS and Google's public DNS (8.8.8.8) give the same address for one.one.one.one, a name that has the same address everywhere.",
        why: `Your DNS answered ${d?.systemAnswer.join(", ") || "nothing"}, Google answered ${d?.publicAnswer.join(", ") || "nothing"}.`,
        cause: "A DNS filter (parental control, ad blocker, company network) or a provider that rewrites answers.",
        steps: [
          "If you use a filter on purpose (or a company or VPN DNS), ignore this.",
          "If websites are blocked or redirected, compare resolvers and switch to one that answers correctly.",
        ],
        fixes: dnsManaged(r) ? [] : ["switch-dns-fastest"],
      },
    }),
  ];
}

function macItems(r: Readings, mk: Mk): Item[] {
  const c = r.connections;
  const items: Item[] = [
    mk({
      id: "open-connections",
      title: "Open Connections",
      value: c ? String(c.total) : "–",
      icon: "computer",
      explain: {
        what: "Network connections this Mac has open to other devices and the internet (not counting connections inside the Mac). Your router tracks each one in a table with limited room. Shown for information.",
        why: `This Mac has ${c?.total} connections open.`,
        cause: "An app or browser tab that opens many connections (sync tools, torrent clients, busy web apps).",
        steps: ["Look at the top apps below and quit the one with the most connections."],
        fixes: [],
      },
      metadata: c
        ? Object.entries(c.byState)
            .sort((a, b) => b[1] - a[1])
            .map(([state, n]) => ({ label: state, text: String(n) }))
        : [],
    }),
    mk({
      id: "half-closed",
      title: "Half-Closed Connections",
      value: c ? String(c.halfClosed) : "–",
      icon: "computer",
      explain: {
        what: "Connections that are finished but not yet cleared (TIME_WAIT, CLOSE_WAIT and similar). They still take room in the router's table.",
        why: `${c?.halfClosed} connections are waiting to close.`,
        cause: "An app opening and closing many short connections.",
        steps: [
          "Quit the app with the most connections.",
          "If websites still fail, unplug the router for 10 to 30 seconds.",
        ],
        fixes: [],
      },
    }),
  ];
  const top = c?.topApps.slice(0, 3) ?? [];
  top.forEach((a, i) => {
    items.push(
      mk({
        id: `app-${i}`,
        title: `${i + 1}. ${a.app}`,
        value: `${a.count} connection${a.count === 1 ? "" : "s"}`,
        icon: "app",
        explain: {
          what: `${a.app} has ${a.count} network connections open. Only your own apps are counted (system processes need administrator rights to list).`,
          why: `${a.app} holds ${a.count} of them.`,
          cause: "A sync tool, a torrent client or a busy browser tab.",
          steps: [`Quit ${a.app}, or restart it.`, "If it is a browser, close the busiest tab."],
          fixes: [],
        },
      }),
    );
  });
  if (top.length === 0) {
    items.push(
      mk({
        id: "app-none",
        title: "Top Apps",
        value: c ? "None" : "–",
        icon: "app",
        explain: { what: "Apps with the most connections." },
      }),
    );
  }
  return items;
}

function pathItems(r: Readings, mk: Mk): Item[] {
  const m = r.mtu;
  const ip = r.publicIp;
  const items = [
    mk({
      id: "mtu",
      title: "MTU",
      value: mtuValue(m),
      tone: rateMtu(m),
      icon: "path",
      explain: {
        what: "The largest packet that crosses your connection in one piece. The test sends a full-size 1500-byte packet (1472 bytes of data plus 28 bytes of headers) that may not be split up (ping -D).",
        rule: "Good is 1500 bytes passing, or a router telling the size it allows (normal on PPPoE, DSL and VPNs).",
        why: m?.reported
          ? `A router on the way answered "fragmentation needed, MTU ${m.reported}": your line carries packets up to ${m.reported} bytes. Lines with PPPoE (1492), DS-Lite (about 1460) or a tunnel over PPPoE (about 1452) work this way, and connections adjust to it automatically.`
          : "Full-size packets vanish without any answer (a black hole): connections that rely on the answer can hang.",
        cause:
          "A router or firewall on the way drops large packets and also blocks the message that would tell your Mac the size.",
        steps: [
          "If all websites load, nothing to do.",
          `If some pages hang half-loaded, set the router's MTU to ${m?.largest ?? 1492} in its settings.`,
        ],
        fixes: ["open-router-admin"],
      },
      metadata: m
        ? [
            {
              label: "Full size (1500)",
              text: m.passes
                ? "Passes"
                : m.state === "reported" || m.state === "local-limit"
                  ? "Normal for this line"
                  : m.state === "unknown"
                    ? "Not measured"
                    : "Doesn't pass",
            },
            ...(m.largest ? [{ label: "Largest that passes", text: `${m.largest} bytes` }] : []),
          ]
        : [],
    }),
    mk({
      id: "public-ip",
      title: "Public IP",
      value: ip?.ip ?? "–",
      copyValue: ip?.ip ?? "",
      icon: "globe",
      explain: {
        what: "The address websites see. It belongs to your provider; the provider name comes from public routing records (Team Cymru).",
      },
      metadata: ip
        ? [
            { label: "IP", text: ip.ip ?? "–" },
            { label: "Provider", text: shortProvider(ip.provider) ?? "–" },
            { label: "Network (AS)", text: ip.asn ?? "–" },
            { label: "Country", text: ip.country ?? "–" },
          ]
        : [],
      links: ip?.ip
        ? [{ title: "Check Reputation on AbuseIPDB", url: `https://www.abuseipdb.com/check/${ip.ip}` }]
        : [],
    }),
  ];
  if (ip?.ip) {
    items.push(
      mk({
        id: "ip-reputation",
        title: "IP Reputation",
        value: "Check on AbuseIPDB",
        copyValue: `https://www.abuseipdb.com/check/${ip.ip}`,
        icon: "lock",
        explain: {
          what: "If someone else used your public IP for spam or attacks, some websites block it. AbuseIPDB shows reports against your address. Opening it sends your IP to abuseipdb.com.",
        },
        links: [{ title: "Check Reputation on AbuseIPDB", url: `https://www.abuseipdb.com/check/${ip.ip}` }],
      }),
    );
  }
  return items;
}

function bannerItems(r: Readings, mk: Mk): Item[] {
  const banners: Item[] = [];
  const internetOverall = internetTones(r).overall;
  const vpnSlows = vpnCarriesInternet(r) && (internetOverall === "orange" || internetOverall === "red");
  const vpnTone: Tone = internetOverall === "red" ? "red" : "orange";
  if (r.captive?.portal) {
    banners.push(
      mk({
        id: "banner-login",
        title: "Login page needed",
        value: "Hotel, airport or café Wi-Fi",
        tone: "red",
        tag: "Log in",
        icon: "login",
        explain: {
          what: "This network shows a login or terms page before anything else works.",
          why: "Apple's connectivity check got a different page instead of its own.",
          cause: "A captive portal (hotel, airport, train or café Wi-Fi).",
          steps: ["Open the login page.", "Accept the terms or sign in."],
          fixes: ["open-login-page"],
        },
        links: r.captive.loginUrl ? [{ title: "Open Login Page", url: r.captive.loginUrl }] : [],
      }),
    );
  }
  if (r.vpn?.active) {
    const ts = r.vpn.tailscale;
    const parts = [r.vpn.name ?? "VPN"];
    if (ts) {
      parts.push(ts.exitNode ? (ts.exitNodeName ? `exit node ${ts.exitNodeName}` : "exit node on") : "exit node off");
      if (ts.relayed !== null) parts.push(ts.relayed ? "relayed" : "direct");
    } else if (r.vpn.fullTunnel) {
      parts.push("all traffic");
    }
    banners.push(
      mk({
        id: "banner-vpn",
        title: "VPN active",
        value: parts.join(", "),
        // The VPN in the way (it carries the internet, and the internet measures worse): the problem row.
        tone: vpnSlows ? vpnTone : "blue",
        tag: vpnSlows ? (ts?.relayed ? "Relayed" : "Detour") : undefined,
        icon: "vpn",
        explain: {
          ...(vpnSlows
            ? {
                why: `The internet measures ${ms(r.internet?.avg)} through ${r.vpn.name ?? "the VPN"}.`,
                steps: [
                  `Turn off ${ts?.exitNode ? "the exit node" : (r.vpn.name ?? "the VPN")} and check again.`,
                  ts?.relayed
                    ? "Optional, if you manage your router's firewall: Tailscale is relayed (slower), so allow its port (UDP 41641) to let it connect directly."
                    : "If you need the VPN, pick a server or exit node closer to you.",
                ],
              }
            : {}),
          what: ts
            ? `Tailscale is on. ${ts.exitNode ? "All internet traffic goes through the exit node, so the internet numbers include that detour." : "Without an exit node only traffic to your tailnet goes through Tailscale; the internet numbers are your own connection."} ${
                ts.relayed === null
                  ? ""
                  : ts.relayed
                    ? "Connections go through a Tailscale relay server, which is slower than connecting directly."
                    : "Connections are direct (peer to peer)."
              }`
            : r.vpn.fullTunnel
              ? `${r.vpn.name ?? "A VPN"} carries all your traffic, so the internet numbers include the VPN's detour.`
              : `${r.vpn.name ?? "A VPN"} is connected.`,
        },
      }),
    );
  }
  if (namesHidden(r)) {
    const denied = r.names?.authorization === "denied";
    banners.push(
      mk({
        id: "banner-names",
        title: "Network name hidden",
        value: denied ? "Location is off for Wi-Fi Status" : "needs Location access",
        tone: "grey",
        tag: "Hidden",
        icon: "wifi",
        explain: {
          what: "macOS only shows Wi-Fi network names to apps that may use Location, because the names of nearby networks reveal where you are. Every other reading works without it.",
          why: denied
            ? "The network name and the access point can't be read while Location is off."
            : "The network name and the access point can't be read yet.",
          cause: denied
            ? "Location access for Wi-Fi Status is turned off in System Settings."
            : "Wi-Fi Status hasn't asked for Location access yet.",
          steps: denied
            ? ["Open System Settings, then Privacy & Security, then Location Services.", "Turn on Wi-Fi Status."]
            : [
                "Choose Show Network Name.",
                "macOS asks whether Wi-Fi Status may use your location: choose Allow. It is used only for network names.",
              ],
          fixes: denied ? ["open-location-settings"] : ["grant-location"],
        },
      }),
    );
  }
  if (isHotspot(r)) {
    banners.push(
      mk({
        id: "banner-hotspot",
        title: "Phone hotspot",
        value: "Metered connection",
        tone: "blue",
        icon: "hotspot",
        explain: {
          what: "You are on a phone's hotspot, which uses mobile data. The automatic speed test never runs here, and Run Speed Test asks first, because a test can move about 1 to 2 GB of data.",
        },
      }),
    );
  }
  // Ethernet, also under a VPN (the port beneath the tunnel decides).
  const port = r.route.physical ?? r.route.interface;
  if (!onWifi(r) && !wifiUnavailable(r) && port && !isTunnel(port)) {
    banners.push(
      mk({
        id: "banner-ethernet",
        title: "On Ethernet",
        value: "Wi-Fi numbers hidden",
        tone: "grey",
        tag: "Ethernet",
        icon: "ethernet",
        explain: {
          what: "A cable (or adapter) carries your traffic, so Wi-Fi readings don't apply. Router, internet and DNS checks still run.",
        },
      }),
    );
  }
  // What a banner says to an AI: no device or network names (they sit in brackets in the value).
  // No device names for the AI (an exit node's name is chosen by whoever set it up).
  // A banner that is the problem (the VPN in the way) gets Copy Check for AI like every problem row.
  for (const b of banners)
    if (b.id === "banner-vpn" && (b.tone === "orange" || b.tone === "red")) b.aiCheck = aiCheck(r, "internet");
  for (const b of banners)
    b.aiContext = `${b.title}: ${b.value.replace(/ \([^)]*\)/g, "").replace(/exit node (?!on\b|off\b)[^,]+/, "exit node on")}`;
  return banners;
}

export { floodingApp, rateGrade };
