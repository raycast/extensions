import { RESTART_MODEM, RESTART_ROUTER, SLOW_DOWNLOAD_STEPS, SQM_STEPS } from "./copy";
import {
  internetTones,
  rateAppConnections,
  rateChannelCrowding,
  dnsTone as dnsToneOf,
  rateGrade,
  routerTones,
  wifiTones,
} from "./thresholds";
import { networkKey } from "./network";
import { expectedLinkRate, networkDownload, rateDownload, rateUpload } from "./thresholds";
import type { Readings, SpeedResult, Tone } from "./types";

/** Fixes the extension can do itself. Each becomes an action button. */
export type FixId =
  | "grant-location"
  | "open-location-settings"
  | "open-radar"
  | "open-channel-scan"
  | "open-router-admin"
  | "restart-wifi"
  | "switch-dns-fastest"
  | "flush-dns"
  | "renew-dhcp"
  | "open-login-page"
  | "copy-support-report"
  | "open-site-wont-load"
  | "open-diagnose-connection"
  | "run-speed-test"
  | "check-ip-reputation";

export type DiagnosisState =
  | "all-good"
  | "weak-signal"
  | "interference"
  | "slow-link"
  | "router-struggling"
  | "router-unreliable"
  | "provider-problem"
  | "no-internet"
  | "login-page"
  | "dns-slow"
  | "bufferbloat"
  | "vpn-in-the-way"
  | "not-on-wifi"
  | "wifi-unavailable";

export interface Diagnosis {
  state: DiagnosisState;
  tone: Tone;
  headline: string;
  meaning: string;
  steps: string[];
  fixes: FixId[];
}

export const ALL_STATES: DiagnosisState[] = [
  "all-good",
  "weak-signal",
  "interference",
  "slow-link",
  "router-struggling",
  "router-unreliable",
  "provider-problem",
  "no-internet",
  "login-page",
  "dns-slow",
  "bufferbloat",
  "vpn-in-the-way",
  "not-on-wifi",
  "wifi-unavailable",
];

const HOTSPOT_GATEWAY = "172.20.10.1";

/** A VPN or tunnel interface (WireGuard/Tailscale utun, IPsec, PPP, OpenVPN tun/tap, gif). One rule everywhere. */
export const isTunnel = (iface: string | null | undefined): boolean =>
  Boolean(iface && /^(utun|ipsec|ppp|tun|tap|gif)\d*/.test(iface));

/** Wi-Fi is the connection in use: joined, and the default route doesn't go out another network port. */
export function onWifi(r: Readings): boolean {
  const w = r.wifi;
  if (!w || !w.associated) return false;
  const iface = r.route.interface;
  if (!iface || iface === w.interfaceName) return true;
  // A VPN's tunnel carries the default route: Wi-Fi counts when it is the port beneath the tunnel.
  if (isTunnel(iface)) return !r.route.physical || r.route.physical === w.interfaceName;
  return false;
}

export function isHotspot(r: Readings): boolean {
  return r.route.gateway === HOTSPOT_GATEWAY || Boolean(r.wifi?.expensive);
}

/** Whether a speed test would use metered data: a phone hotspot or Low Data Mode, or unknown. */
export type Metered = "metered" | "unmetered" | "unknown";

/**
 * Metered when the router is a phone hotspot or macOS reports the connection as expensive or in Low Data Mode;
 * unknown when the Wi-Fi helper gave no reading (it failed), so nothing says the connection is unmetered.
 */
export function meteredState(r: Pick<Readings, "wifi" | "route">): Metered {
  if (isHotspot(r as Readings) || r.wifi?.constrained) return "metered";
  return r.wifi ? "unmetered" : "unknown";
}

export function namesHidden(r: Readings): boolean {
  if (!onWifi(r)) return false;
  // Names not read yet (the first refresh): unknown, no banner. The names read says whether Location is needed.
  if (r.names === null && !r.wifi?.ssid) return false;
  const ssid = r.names?.ssid ?? r.wifi?.ssid ?? null;
  return !ssid;
}

const SPEED_TEST_RECENT_MS = 60 * 60 * 1000;

/**
 * The last speed test, when it counts for the verdict: run on this network (same network key) within the
 * last hour. An old result or one from another network says nothing about this connection now.
 */
export function recentSpeedTest(r: Readings): SpeedResult | null {
  const s = r.lastSpeedTest;
  if (!s || r.at - s.at > SPEED_TEST_RECENT_MS || s.at > r.at + 60_000) return null;
  const key = r.cachedKey ?? networkKey(r);
  if (!key || s.networkKey !== key) return null;
  return s;
}

/** Speed results stay meaningful for this long: a plan's speed rarely changes. */
const SPEED_TEST_NETWORK_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The last speed test on this network within 30 days: its download and upload describe your line (activities,
 * the link-rate rule). Bufferbloat and the verdict use `recentSpeedTest` (the last hour) instead.
 */
export function networkSpeedTest(r: Readings): SpeedResult | null {
  const s = r.lastSpeedTest;
  if (!s || r.at - s.at > SPEED_TEST_NETWORK_MS || s.at > r.at + 60_000) return null;
  const key = r.cachedKey ?? networkKey(r);
  if (!key || s.networkKey !== key) return null;
  return s;
}

/** Network name, or null when hidden. */
export function networkName(r: Readings): string | null {
  return r.names?.ssid ?? r.wifi?.ssid ?? null;
}

/** The public resolver that answered fastest, when it beats the current one by at least 20 %. */
export function fastestDns(r: Readings): { label: string; server: string; ms: number } | null {
  const d = r.dns;
  const best = (d?.compare ?? [])
    .filter((c): c is { label: string; server: string; ms: number } => c.ms !== null)
    .sort((a, b) => a.ms - b.ms)[0];
  if (!best) return null;
  if (d?.lookupMs !== null && d?.lookupMs !== undefined && !d.failed && best.ms > d.lookupMs * 0.8) return null;
  return best;
}

/** The app with the most connections, when it is over the limit. */
export function floodingApp(r: Readings): string | null {
  const top = r.connections?.topApps[0];
  return top && rateAppConnections(top.count) !== "green" ? top.app : null;
}

/** Picks the one state that explains the readings best. The order is the priority. */
export function diagnose(r: Readings): Diagnosis {
  const wifi = wifiTones(r);
  const router = routerTones(r);
  const internet = internetTones(r);
  const dnsTone = dnsToneOf(r);
  const usingWifi = onWifi(r);
  const routerReachable = r.router !== null && r.router.received > 0;
  // Pings can be blocked (hotels, companies): "no internet" also needs the web check to have failed.
  const internetDown = r.internet !== null && r.internet.received === 0 && r.captive !== null && !r.captive.checked;

  if (r.captive?.portal) return STATES["login-page"]();

  // The internet doesn't answer and the web check failed: no internet, whatever the router's pings say (its
  // silence, or a missing reading, alone says nothing; never "your provider" on a router that wasn't measured).
  if (internetDown && r.route.gateway)
    return STATES["no-internet"](
      usingWifi,
      routerReachable ? "answers" : r.router ? "silent" : "unknown",
      isHotspot(r),
    );

  // No router at all (Wi-Fi off and no cable, or joined without an address): nothing beyond the Mac can be
  // judged, so this is never the provider's or the router's fault.
  if (!r.route.gateway) return STATES["not-on-wifi"](r);

  // The Wi-Fi link comes first: a weak signal explains everything behind it.
  // A low signal-to-noise ratio with a good signal is noise (interference below), not a weak signal.
  if (usingWifi && (wifi.rssi === "red" || (wifi.snr === "red" && wifi.rssi !== "green" && wifi.noise !== "red")))
    return STATES["weak-signal"](r.wifi?.band === "2.4");

  // Router and internet both silent: pings are blocked (or unknown yet), so the router's silence isn't a fault.
  const allSilent = r.router?.received === 0 && r.internet?.received === 0;
  // Pings to the router travel over the radio: on a noisy channel, a router that drops or delays packets is the
  // Wi-Fi's fault, so interference is named before the router. With clean router readings the noise isn't the
  // cause of a problem further out (provider, DNS): those keep their place, interference comes after them.
  const noisy = usingWifi && (wifi.noise === "red" || (wifi.noise === "orange" && wifi.snr !== "green"));
  const routerAffected =
    !router.unreliable &&
    !allSilent &&
    [router.ping, router.jitter, router.loss].some((t) => t === "orange" || t === "red");
  const interferenceState = () =>
    STATES.interference(
      true,
      rateChannelCrowding(r.networksOnChannel) === "orange",
      wifi.noise === "red" ? "red" : "orange",
    );
  if (noisy && routerAffected) return interferenceState();

  const routerRed = !router.unreliable && !allSilent && [router.ping, router.jitter, router.loss].includes("red");
  // "The internet behind it suffers too" needs an internet reading that is actually worse, not a missing one.
  if (routerRed && (internet.overall === "orange" || internet.overall === "red"))
    return STATES["router-struggling"](r, router, internet.overall);

  // A VPN is only "in the way" when it carries internet traffic (full tunnel or a Tailscale exit node).
  if (vpnCarriesInternet(r) && (internet.overall === "orange" || internet.overall === "red")) {
    return STATES["vpn-in-the-way"](r, internet.overall === "red" ? "red" : "orange");
  }

  const routerFine = router.unreliable || ![router.ping, router.jitter, router.loss].includes("red");
  // The provider is at fault when the internet drops packets or answers unevenly. A steady high ping alone is
  // usually distance (or a satellite link): the activity verdict says what it limits (games), not "call them".
  const internetFaulty = internet.loss === "red" || internet.jitter === "red";
  if (routerFine && internetFaulty) return STATES["provider-problem"](r, usingWifi, wifi.rssi);

  if (dnsTone === "red" && internet.overall !== "red") return STATES["dns-slow"](r);

  const recent = recentSpeedTest(r);
  if (recent && rateGrade(recent.grade) === "red") return STATES.bufferbloat(recent.grade);

  if (usingWifi && r.wifi?.rssi !== null && r.wifi?.rssi !== undefined) {
    // Interference needs evidence that it costs something: loud noise, or noise that already costs
    // signal-to-noise. A crowded channel alone is information (Nearby Networks), never the verdict.
    if (noisy) return interferenceState();
    // The Wi-Fi link limits you: slower than your measured internet, or very low with a weak signal.
    if (wifi.linkRate === "orange" || wifi.linkRate === "red") return STATES["slow-link"](r);
  }

  if (router.unreliable) return STATES["router-unreliable"](r, internet.overall, dnsTone);

  // "All good" only when the key readings were measured: a missing reading is never good.
  const missing = missingReadings(r);
  // "Internet fast" must not stand next to a recent speed test on this network that measured a slow line, on
  // Wi-Fi, on a cable or without Wi-Fi readings alike.
  // Orange or red: under 25 Mbps down or 3 Mbps up limits 4K, several streams or video calls.
  const limits = (t: Tone) => t === "orange" || t === "red";
  const slow =
    recent && (limits(rateDownload(recent.downloadMbps)) || limits(rateUpload(recent.uploadMbps))) ? recent : null;
  if (slow && !missing.length) return STATES["slow-line"](slow, usingWifi && !wifiUnavailable(r));

  if (wifiUnavailable(r)) return STATES["wifi-unavailable"]();

  if (!usingWifi) return STATES["not-on-wifi"](r);

  return STATES["all-good"](missing);
}

/** The key readings that weren't measured ("your router", "the internet", "DNS"): never called good. */
export function missingReadings(r: Readings): string[] {
  const internet = internetTones(r);
  const allSilent = r.router?.received === 0 && r.internet?.received === 0;
  return [
    r.router && !(allSilent && internet.overall === "grey") ? null : "your router",
    internet.overall === "grey"
      ? r.internet?.received === 0 && r.captive?.checked
        ? "the internet (pings are blocked on this network)"
        : "the internet"
      : null,
    dnsToneOf(r) === "grey" ? "DNS" : null,
  ].filter((x): x is string => x !== null);
}

/** "Wi-Fi readings unavailable." (the grey verdict when Wi-Fi carries the traffic but can't be read). */
export function wifiUnavailableDiagnosis(): Diagnosis {
  return STATES["wifi-unavailable"]();
}

/** "Connected. Some readings couldn't be measured." for the readings given (the grey all-good verdict). */
export function notMeasuredDiagnosis(missing: string[]): Diagnosis {
  return STATES["all-good"](missing);
}

/** The VPN carries internet traffic: it holds the default route, or Tailscale uses an exit node. */
export function vpnCarriesInternet(r: Readings): boolean {
  // A tunnel holding the default route carries everything, known from the first refresh on.
  return Boolean((r.vpn?.active && (r.vpn.fullTunnel || r.vpn.tailscale?.exitNode)) || isTunnel(r.route.interface));
}

/** Traffic goes over the Wi-Fi port, but the Wi-Fi readings themselves are missing (helper failed). */
export function wifiUnavailable(r: Readings): boolean {
  // Joined and carrying traffic, but no signal reading.
  if (onWifi(r) && (r.wifi?.rssi === null || r.wifi?.rssi === undefined)) return true;
  return !r.wifi && Boolean(r.wifiPort) && (r.route.physical ?? r.route.interface) === r.wifiPort;
}

const internetFine = (r?: Readings) => Boolean(r && internetTones(r).overall === "green");

const fmtRate = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

// The same rounding as mbps() in model.ts (whole from 10 Mbps), which can't be imported here (cycle).
const speedText = (v: number | null) =>
  v === null ? "an unknown speed" : `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} Mbps`;

const joinWords = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

const STATES = {
  "all-good": (missing: string[] = []): Diagnosis =>
    // Hotels and companies often block pings: websites load, only the delay can't be measured. Not a fault and
    // nothing to wait for.
    missing.some((m) => m.includes("pings are blocked")) && !missing.includes("DNS")
      ? {
          state: "all-good",
          tone: "grey",
          headline: "Connected. This network blocks pings.",
          meaning: `Websites load, so the connection works. This network doesn't answer pings, so the delay to ${missing.includes("your router") ? "your router and the internet" : "the internet"} can't be measured here.`,
          steps: ["If websites load, there is nothing to do.", "Run a speed test to measure this network another way."],
          fixes: ["run-speed-test", "open-site-wont-load"],
        }
      : missing.length
        ? {
            state: "all-good",
            tone: "grey",
            headline: "Connected. Some readings couldn't be measured.",
            meaning: `Couldn't measure ${joinWords(missing)}. Everything that was measured is in the good range.`,
            steps: ["Wait for the next refresh (a few seconds).", "If websites load, there is nothing to do."],
            fixes: ["open-site-wont-load"],
          }
        : {
            state: "all-good",
            tone: "green",
            headline: "All good. Wi-Fi strong, internet fast.",
            meaning:
              "Your Wi-Fi signal, your router, your internet connection and DNS all measure in the good range right now.",
            steps: ["If one website still won't load, type its address in the search bar to check it."],
            fixes: ["open-site-wont-load", "run-speed-test"],
          },
  "slow-line": (s: SpeedResult, wifiMeasured: boolean): Diagnosis => ({
    state: "all-good",
    tone: rateDownload(s.downloadMbps) === "red" || rateUpload(s.uploadMbps) === "red" ? "red" : "orange",
    headline: wifiMeasured ? "Slow line: Wi-Fi and router are fine." : "Slow line: the router is fine.",
    meaning: `${wifiMeasured ? "Wi-Fi, router" : "Your router"} and internet answer well, but your last speed test on this network measured ${speedText(s.downloadMbps)} down and ${speedText(s.uploadMbps)} up. Big downloads, uploads and video calls will be slow.`,
    steps: [...SLOW_DOWNLOAD_STEPS],
    fixes: ["run-speed-test", "copy-support-report"],
  }),
  "weak-signal": (on24: boolean): Diagnosis => ({
    state: "weak-signal",
    tone: "red",
    headline: "Your Wi-Fi signal is weak.",
    meaning:
      "Your Mac hears the router only faintly, so it falls back to slow, error-prone transmission. Everything behind it (router, internet) can suffer: calls may break up, and the connection may drop if it gets weaker.",
    steps: [
      "Move closer to the router, or away from walls, metal and furniture between you and it.",
      "On a mesh system, check which access point you are on: the closest one should be the strongest.",
      on24
        ? "You are on 2.4 GHz. If you're within one or two rooms of the router, move closer so your Mac can use 5 GHz (faster, shorter range). Only if your router lists 5 GHz as a separate network, join that one."
        : "Use Find a Better Spot to walk around and find a stronger signal.",
    ],
    fixes: ["open-radar", "restart-wifi"],
  }),
  interference: (noisy: boolean, crowded: boolean, tone: Tone): Diagnosis => ({
    state: "interference",
    tone,
    headline:
      noisy && !crowded
        ? "Radio noise is drowning your Wi-Fi out."
        : crowded && !noisy
          ? "Neighboring networks crowd your Wi-Fi channel."
          : "Noise and neighboring networks drown your Wi-Fi out.",
    meaning:
      noisy && crowded
        ? "There is a lot of radio noise on your channel, and several strong neighboring networks share it. Your router and your Mac may have to wait and repeat transmissions, which can cost speed and add delay."
        : noisy
          ? "There is a lot of radio noise on your channel. Your router and your Mac may have to repeat transmissions, which can cost speed and add delay."
          : "Several strong neighboring networks share your channel. They take turns with yours, so Wi-Fi gets slower at busy times.",
    steps: [
      "Check Nearby Networks. Only if it recommends a clearly freer channel, set that channel in your router; otherwise leave the channel on Auto.",
      "On 2.4 GHz, keep the router away from microwaves, Bluetooth devices, baby monitors and cordless phones.",
    ],
    fixes: ["open-channel-scan", "open-router-admin"],
  }),
  "slow-link": (r: Readings): Diagnosis => {
    const w = r.wifi;
    const max = expectedLinkRate(w?.phyMode ?? null, w?.channelWidth ?? null);
    const down = networkDownload(r);
    const rate = w?.txRate ?? 0;
    // Wi-Fi 5 or newer is already a modern mode: no "turn off legacy mode" advice then.
    // On 2.4 GHz, Wi-Fi 4 (802.11n) is the newest mode before Wi-Fi 6; Wi-Fi 5 doesn't exist there.
    const on24 = w?.band === "2.4";
    const modern =
      w?.phyMode === "802.11ac" ||
      w?.phyMode === "802.11ax" ||
      w?.phyMode === "802.11be" ||
      (on24 && w?.phyMode === "802.11n");
    const bottleneck = down !== null && rate < down;
    const weak = wifiTones(r).rssi !== "green";
    return {
      state: "slow-link",
      tone: "orange",
      headline: bottleneck ? "Your Wi-Fi is slower than your internet." : "Weak signal keeps your Wi-Fi link slow.",
      meaning: bottleneck
        ? `Your Mac talks to the router at ${fmtRate(rate)} Mbps, less than the ${speedText(down)} your internet delivered in its last speed test here, so downloads can't reach your line's speed.`
        : `Your Mac talks to the router at ${fmtRate(rate)} Mbps, under a quarter of the roughly ${max ?? "?"} Mbps this band and width allow, because the signal is weak where you are.`,
      steps: weak
        ? [
            "Move closer to the router, or away from walls and metal.",
            "Use Find a Better Spot to walk to a stronger signal.",
            "Turn Wi-Fi off and on so your Mac negotiates the link again.",
          ]
        : modern
          ? [
              "Turn Wi-Fi off and on so your Mac negotiates the link again.",
              "Check Nearby Networks in case the channel is busy.",
              RESTART_ROUTER,
            ]
          : [
              `In your router's settings, turn on ${on24 ? "Wi-Fi 4 (802.11n)" : "Wi-Fi 5 (802.11ac)"} or newer instead of a legacy or compatibility mode.`,
              "Set the channel width to Auto on 5 GHz and 6 GHz, and 20 MHz on 2.4 GHz (Apple's recommendation).",
              "Turn Wi-Fi off and on so your Mac reconnects at the new speed.",
            ],
      // The first step is moving (weak), reconnecting (modern mode) or the router setting (legacy mode).
      fixes: weak
        ? ["open-radar", "restart-wifi"]
        : modern
          ? ["restart-wifi", "open-router-admin"]
          : ["open-router-admin", "restart-wifi"],
    };
  },
  "router-struggling": (
    r: Readings,
    router: { ping: Tone; jitter: Tone; loss: Tone },
    internetTone: Tone,
  ): Diagnosis => ({
    state: "router-struggling",
    tone: "red",
    headline: "Your router is struggling.",
    // What the router readings show, and the internet only when it was measured.
    meaning: `Your router ${
      r.router?.received === 0
        ? "doesn't answer pings"
        : router.loss === "red"
          ? `drops packets (${r.router?.lossPct} % lost)`
          : router.ping !== "red" && router.jitter === "red"
            ? "answers unevenly (high jitter)"
            : "answers slowly"
    }${internetTone === "orange" || internetTone === "red" ? ", and the internet behind it suffers too" : ""}. The router itself is the bottleneck.`,
    steps: [
      "Unplug the router for 10 to 30 seconds, plug it back in and wait until its lights settle (never while it is updating its firmware).",
      "If it keeps happening, the router may be overloaded (too many devices) or too old for your line.",
    ],
    fixes: ["open-router-admin", "restart-wifi"],
  }),
  "router-unreliable": (r: Readings, internetTone: Tone, dnsTone: Tone): Diagnosis => {
    const silent = Boolean(r.router && r.router.received === 0 && (r.internet?.received ?? 0) > 0);
    const byLoss = silent || Boolean(r.router && r.router.lossPct > 0 && (r.internet?.lossPct ?? 1) === 0);
    const rssiTone = onWifi(r) ? wifiTones(r).rssi : "green";
    const restFine = internetTone === "green" && dnsTone === "green" && rssiTone === "green";
    // Only point at "orange rows" when there are some; otherwise the rest just wasn't measured.
    const worse = [internetTone, dnsTone, rssiTone].some((t) => t === "orange" || t === "red");
    return {
      state: "router-unreliable",
      tone: "blue",
      headline: restFine
        ? "Router pings are unreliable; your connection is fine."
        : "Router pings are unreliable, which is normal for many routers.",
      meaning: byLoss
        ? `Your router ${r.router?.received === 0 ? "doesn't answer pings at all" : "skipped some pings to itself"}, but ${r.internet?.lossPct ? "pings through it to the internet arrive" : "no ping through it to the internet was lost"}: routers often drop or deprioritize pings to themselves. Traffic through the router isn't affected.`
        : (r.router?.avg ?? 0) > (r.internet?.avg ?? Infinity)
          ? "Your router answers pings more slowly than the internet does, so traffic through it is fine. Either the router answers pings to itself at low priority, or your Mac's Wi-Fi briefly switches channels for AirDrop or AirPlay."
          : "Your router answers pings to itself unevenly, but pings through it to the internet are steady, so traffic through it is fine. Either the router answers pings to itself at low priority, or your Mac's Wi-Fi briefly switches channels for AirDrop or AirPlay.",
      steps: restFine
        ? ["Nothing to do."]
        : worse
          ? ["The router reading isn't the problem: look at the orange rows below."]
          : ["The router reading isn't the problem. Some other readings weren't measured: wait for the next refresh."],
      fixes: ["run-speed-test"],
    };
  },
  "provider-problem": (r: Readings, usingWifi: boolean, rssiTone: Tone): Diagnosis => {
    // "Fine" only for what was measured and is good (review V5): Ethernet never mentions Wi-Fi.
    const routerOk = Boolean(r.router && r.router.received > 0);
    const wifiOk = usingWifi && rssiTone === "green";
    const fine = usingWifi
      ? wifiOk && routerOk
        ? "Your Wi-Fi and router are fine."
        : routerOk
          ? "Your router is fine."
          : ""
      : routerOk
        ? "Your connection to the router is fine."
        : "";
    const local =
      wifiOk && routerOk ? "Your Wi-Fi and your router measure fine" : routerOk ? "Your router answers" : "";
    const down = r.internet?.received === 0;
    const what = down ? "doesn't answer" : "is slow or loses packets";
    // On a phone's hotspot the "router" is the phone: its mobile connection is the line, not a modem.
    if (isHotspot(r))
      return {
        state: "provider-problem",
        tone: "red",
        headline: "It's the phone's mobile connection.",
        meaning: `${routerOk ? "The phone answers, but the" : "The"} internet behind it ${what}. The problem is the phone's mobile signal or the carrier.`,
        steps: [
          "Move the phone where it gets a better mobile signal (near a window, higher up).",
          "Turn airplane mode on and off on the phone.",
          "Check whether your plan slows the hotspot down (data limit reached).",
        ],
        fixes: [],
      };
    return {
      state: "provider-problem",
      tone: "red",
      headline: fine
        ? `It's your provider. ${fine}`
        : `It's your provider: the internet beyond your router ${down ? "doesn't answer" : "is slow"}.`,
      meaning: `${local ? `${local}, but the internet behind it ${what}` : `The internet ${what}`}. The problem is between your router and the internet: the modem, the line or the provider.`,
      steps: [
        "Check your provider's status page or social media for an outage.",
        RESTART_MODEM,
        "If it continues, call your provider and give them the report (Copy Report for Support).",
      ],
      fixes: ["copy-support-report", "run-speed-test"],
    };
  },
  "no-internet": (wifi: boolean, router: "answers" | "silent" | "unknown" = "answers", hotspot = false): Diagnosis => ({
    state: "no-internet",
    tone: "red",
    headline: wifi ? "Connected to Wi-Fi, but no internet." : "Connected, but no internet.",
    meaning:
      router === "answers"
        ? "Your router answers, but nothing beyond it does. The internet connection behind the router is down."
        : `Nothing on the internet answers, and websites don't load.${router === "silent" ? " The router doesn't answer pings either (many never do)." : ""} The break is at the router or the line behind it.`,
    // On a phone's hotspot the phone is the router and its mobile data the line: no modem to restart.
    steps: hotspot
      ? [
          "Check that mobile data is on for the phone and its hotspot.",
          "Move the phone where it gets a better mobile signal, or turn airplane mode on and off on it.",
          "Check whether your plan's data limit is reached.",
        ]
      : [
          "Check whether the network needs a login page (hotels, trains, airports): open any website in the browser.",
          RESTART_MODEM,
          "Check your provider's status page from your phone's mobile data.",
        ],
    fixes: hotspot ? [] : ["open-login-page", "open-router-admin", "copy-support-report"],
  }),
  "login-page": (): Diagnosis => ({
    state: "login-page",
    tone: "red",
    headline: "This network needs you to log in.",
    meaning:
      "The network intercepts web requests and shows a login or terms page first (hotel, airport, train or café Wi-Fi). Until you accept it, nothing else works.",
    steps: ["Open the login page.", "Accept the terms or sign in.", "Come back here: the verdict updates by itself."],
    fixes: ["open-login-page"],
  }),
  "dns-slow": (r?: Readings): Diagnosis => {
    const managed = ["Tailscale", "VPN", "Local network"].includes(r?.dns?.source.label ?? "");
    return {
      state: "dns-slow",
      tone: "red",
      headline: r?.dns?.failed
        ? "Websites can't start loading: DNS doesn't answer."
        : "Websites are slow to start loading: DNS is slow.",
      meaning: r?.dns?.failed
        ? `Before a website can load, your Mac looks up its address (DNS). That lookup gets no answer, so new sites can't start loading${internetFine(r) ? ", although the connection itself is fine" : ""}.`
        : `Before a website can load, your Mac looks up its address (DNS). That lookup is slow, so every new site waits before it even starts${internetFine(r) ? ", although the connection itself is fine" : ""}.`,
      steps: managed
        ? [
            `Your DNS comes from ${r?.dns?.source.label}: check that connection (switching DNS would break its own names).`,
            "Flush the DNS cache.",
          ]
        : [
            "Compare your DNS with Cloudflare (1.1.1.1) and Google (8.8.8.8): see the DNS layer.",
            "Switch to the fastest one; switch back to Router on hotel or airport Wi-Fi, where a fixed DNS can block the login page.",
            r?.dns?.failed
              ? "If websites still don't load, flush the DNS cache."
              : "If websites still start slowly, flush the DNS cache.",
          ],
      fixes: managed ? ["flush-dns"] : ["switch-dns-fastest", "flush-dns"],
    };
  },
  bufferbloat: (grade: string | null): Diagnosis => ({
    state: "bufferbloat",
    tone: "red",
    headline: "Calls will stutter when something downloads.",
    meaning: `Your last speed test got bufferbloat grade ${grade}: when the line is busy, packets wait in an overfull queue, usually in the router or modem. Calls, games and remote sessions lag whenever something big downloads or uploads.`,
    steps: [...SQM_STEPS],
    fixes: ["open-router-admin", "run-speed-test"],
  }),
  // The verdict's tone is the internet's (the path node and the Internet row show the same reading).
  "vpn-in-the-way": (r: Readings, tone: Tone = "orange"): Diagnosis => {
    const ts = r.vpn?.tailscale;
    const steps = [`Turn off ${ts?.exitNode ? "the exit node" : `${r.vpn?.name ?? "the VPN"}`} and check again.`];
    if (ts?.relayed) {
      steps.push(
        "Optional, if you manage your router's firewall: Tailscale is relayed (slower), so allow its port (UDP 41641) to let it connect directly.",
      );
    } else if (r.vpn?.name === "Tailscale") {
      steps.push("If you use an exit node, pick one closer to you.");
    } else {
      steps.push("If you need the VPN, pick a server closer to you.");
    }
    steps.push("Run a speed test with and without the VPN to compare.");
    return {
      state: "vpn-in-the-way",
      tone,
      headline: "Your VPN is slowing you down.",
      meaning: `${r.vpn?.name ?? "A VPN"} is on and the internet measures slow. All your traffic takes a detour through the VPN, which adds delay.`,
      steps,
      fixes: ["run-speed-test"],
    };
  },
  "wifi-unavailable": (): Diagnosis => ({
    state: "wifi-unavailable",
    tone: "grey",
    headline: "Wi-Fi readings unavailable.",
    meaning:
      "Your traffic goes over Wi-Fi, but the Wi-Fi readings (signal, noise, link rate) couldn't be read this time. Router, internet and DNS checks still run.",
    steps: ["Wait a few seconds: the next refresh tries again.", "If it stays like this, quit and reopen the command."],
    fixes: [],
  }),
  "not-on-wifi": (r: Readings): Diagnosis => {
    if (r.wifi?.associated && !r.route.gateway) {
      return {
        state: "not-on-wifi",
        tone: "red",
        headline: "Joined Wi-Fi, but the router gave this Mac no address.",
        meaning:
          "Your Mac is connected to the Wi-Fi network, but it has no router to send traffic to: the network didn't hand out an address (DHCP), or it is still trying.",
        steps: [
          "Renew the address from the router.",
          "Turn Wi-Fi off and on.",
          "If it keeps happening, restart the router: it may have run out of addresses.",
        ],
        fixes: ["renew-dhcp", "restart-wifi"],
      };
    }
    return {
      state: "not-on-wifi",
      tone: "grey",
      headline:
        r.wifi?.powerOn === false && !r.route.gateway
          ? "Wi-Fi is off and there's no other connection."
          : r.wifi?.powerOn === false
            ? "Wi-Fi is off. Internet and DNS checks still run."
            : r.route.gateway
              ? "You're on Ethernet. Wi-Fi isn't in use."
              : "Not connected to any network.",
      meaning: r.route.gateway
        ? "Wi-Fi numbers are hidden because Wi-Fi is not what carries your traffic. The router, internet and DNS checks still run on the connection you use."
        : "This Mac has no router to talk to, so there is nothing to measure beyond it.",
      steps: r.route.gateway
        ? ["Nothing to do, unless you meant to use Wi-Fi: then turn it on and join a network."]
        : ["Turn Wi-Fi on and join a network, or plug in a cable."],
      fixes: r.route.gateway ? ["run-speed-test"] : [],
    };
  },
};

/** Action titles of the fixes, shared by the extension and the dev preview. */
export const FIX_TITLES: Record<FixId, string> = {
  "grant-location": "Show Network Name",
  "open-location-settings": "Open Location Settings",
  "open-radar": "Find a Better Spot",
  "open-channel-scan": "Show Nearby Networks",
  "open-router-admin": "Open Router Admin Page",
  "restart-wifi": "Reconnect Wi-Fi",
  "switch-dns-fastest": "Switch to the Fastest DNS",
  "flush-dns": "Flush DNS Cache",
  "renew-dhcp": "Renew Address from Router",
  "open-login-page": "Open Login Page",
  "copy-support-report": "Copy Report for Support",
  "open-site-wont-load": "Check a Website",
  "open-diagnose-connection": "Open Wi-Fi Status",
  "run-speed-test": "Run Speed Test",
  "check-ip-reputation": "Check IP Reputation",
};
