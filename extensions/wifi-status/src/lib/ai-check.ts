import { onWifi, recentSpeedTest, wifiUnavailable } from "./diagnose";
import { validNoise } from "./thresholds";
import { fmtNum, keyNumbers, mbps, type MainModel } from "./model";
import type { MtuReading, Readings, SpeedResult, Tone } from "./types";

export type CheckScope = "verdict" | "wifi" | "router" | "internet" | "dns" | "mac" | "path" | "speed";

// One decimal below 100, none from 100 (as on screen); Mbps whole like the speed card; no unit on a dash.
const n = (v: number | null | undefined, unit: string) =>
  v === null || v === undefined
    ? "–"
    : unit === "Mbps"
      ? mbps(v)
      : `${Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${unit}`.replace(/^-/, "−");

function pingLine(label: string, p: Readings["router"]): string {
  if (!p) return `${label}: not measured`;
  if (p.received === 0) return `${label} (${p.target}): no answer to ${p.sent} pings`;
  return `${label} (${p.target}): avg ${n(p.avg, "ms")} (min ${n(p.min, "ms")}, max ${n(p.max, "ms")}), jitter ${n(p.jitter, "ms")}, ${p.lossPct} % loss`;
}

const MTU_LINE: Record<MtuReading["state"], (m: MtuReading) => string> = {
  pass: () => "1500 bytes (full size passes)",
  reported: (m) => `${m.largest ?? m.reported} bytes (a router reports MTU ${m.reported}, normal for PPPoE or tunnels)`,
  "local-limit": () => "limited by this Mac's own interface (a VPN or tunnel)",
  "black-hole": (m) => `${m.largest} bytes; 1500-byte packets vanish without an answer`,
  unknown: () => "not measured (even small test pings got no answer)",
};

function seen(r: Readings, scope: CheckScope, speed: SpeedResult | null): string[] {
  const w = r.wifi;
  const wifiLine =
    onWifi(r) && w
      ? `Wi-Fi: signal ${n(w.rssi, "dBm")}, noise ${n(validNoise(w.rssi, w.noise), "dBm")}, link rate ${w.txRate === null || w.txRate === undefined ? "–" : `${fmtNum(w.txRate)} Mbps`}, ${w.band ?? "?"} GHz channel ${w.channel ?? "?"}${w.channelWidth ? ` (${w.channelWidth} MHz)` : ""}, ${w.phyMode ?? "unknown mode"}`
      : wifiUnavailable(r)
        ? "Wi-Fi: readings unavailable this time (traffic goes over Wi-Fi)"
        : `Not on Wi-Fi (traffic goes over ${r.route.physical ?? r.route.interface ?? "nothing"})`;
  const dnsLine = r.dns
    ? `DNS: ${r.dns.failed ? "lookup failed" : `lookup ${n(r.dns.lookupMs, "ms")}`} via ${r.dns.source.label}${r.dns.source.server ? ` (${r.dns.source.server})` : ""}${r.dns.consistent === false ? ", different answer than Google's 8.8.8.8" : ""}`
    : "DNS: not measured";
  const c = r.connections;
  const macLine = c
    ? `This Mac: ${c.total} open TCP connections, ${c.halfClosed} half-closed; most: ${c.topApps
        .slice(0, 3)
        .map((a) => `${a.app} ${a.count}`)
        .join(", ")}`
    : "This Mac: connections not counted";
  const m = r.mtu;
  const mtuLine = m ? `Largest packet through: ${MTU_LINE[m.state](m)}` : "MTU: not measured";
  const vpnLine = r.vpn?.active
    ? `VPN: ${r.vpn.name ?? "on"}${r.vpn.fullTunnel || r.vpn.tailscale?.exitNode ? ", carries all traffic" : ""}${r.vpn.tailscale?.relayed ? ", relayed" : ""}`
    : null;
  const speedLine = speed
    ? `Speed test (macOS networkQuality): down ${n(speed.downloadMbps, "Mbps")}, up ${n(speed.uploadMbps, "Mbps")}, idle latency ${n(speed.idleMs, "ms")}, under load ${n(speed.loadedMs, "ms")}${speed.rpm ? ` (${speed.rpm} RPM)` : ""}`
    : null;
  switch (scope) {
    case "wifi":
      return [wifiLine, pingLine("Ping to my router", r.router)];
    case "router":
    case "internet":
      return [
        pingLine("Ping to my router", r.router),
        pingLine("Ping to the internet", r.internet),
        ...(vpnLine ? [vpnLine] : []),
      ];
    case "dns":
      return [dnsLine, pingLine("Ping to the internet", r.internet)];
    case "mac":
      return [macLine];
    case "path":
      // Never the public IP itself (S5): the provider is enough to ask about the line.
      return [mtuLine, `Internet provider: ${r.publicIp?.provider ?? "unknown"}`];
    case "speed":
      return [speedLine ?? "Speed test: none yet", pingLine("Ping to my router", r.router)];
    case "verdict":
      return [
        wifiLine,
        pingLine("Ping to my router", r.router),
        pingLine("Ping to the internet", r.internet),
        dnsLine,
        ...(vpnLine ? [vpnLine] : []),
      ];
  }
}

function commands(r: Readings, scope: CheckScope): string[] {
  const gw = r.route.gateway ?? "<router address>";
  const target = r.internet?.target ?? "1.1.1.1";
  const all: Record<CheckScope, string[]> = {
    wifi: ["system_profiler SPAirPortDataType", `ping -c 10 -i 0.2 ${gw}`],
    router: ["route -n get default", `ping -c 10 -i 0.2 ${gw}`, `ping -c 10 -i 0.2 ${target}`],
    internet: [`ping -c 10 -i 0.2 ${target}`, `ping -c 10 -i 0.2 ${gw}`, "networkQuality -v"],
    dns: ["scutil --dns | head -20", "dig example.com", "dig @8.8.8.8 example.com"],
    mac: [
      "netstat -an -p tcp | awk 'NR>2 {print $6}' | sort | uniq -c | sort -rn",
      "lsof -i -n -P | awk 'NR>1 {print $1}' | sort | uniq -c | sort -rn | head",
    ],
    path: ["ping -D -s 1472 -c 1 8.8.8.8", "curl -s https://1.1.1.1/cdn-cgi/trace"],
    speed: ["networkQuality -v", `ping -c 10 -i 0.2 ${target}`],
    verdict: [
      "route -n get default",
      `ping -c 10 -i 0.2 ${gw}`,
      `ping -c 10 -i 0.2 ${target}`,
      "scutil --dns | head -20",
    ],
  };
  return all[scope];
}

const QUESTION: Record<CheckScope, string> = {
  verdict: "What is the most likely cause, and what should I change first on my router or Mac?",
  wifi: "How can I get a better Wi-Fi signal here, and what should I change on my router?",
  router: "Is my router the bottleneck, and what should I change on it?",
  internet: "Is this my internet provider's problem, and what should I tell them?",
  dns: "Which DNS settings should I use on my Mac or router?",
  mac: "Is any of these apps using the network more than it should?",
  path: "Do I need to change the MTU on my router?",
  speed: "What should I change on my router so calls stay smooth while something downloads?",
};

/**
 * A short block to paste into Claude or ChatGPT: what was measured (with numbers), the commands that
 * measured it (to run in Terminal and paste the output), one question. No network name, access point or
 * public IP.
 */
export function aiCheck(r: Readings, scope: CheckScope, headline?: string): string {
  const speed = scope === "speed" ? r.lastSpeedTest : recentSpeedTest(r);
  const lines = [
    "I'm checking my internet connection on a Mac (macOS). Here is what I measured:",
    ...(headline ? [`Diagnosis: ${headline}`] : []),
    ...seen(r, scope, speed).map((l) => `- ${l}`),
    "Commands I used (I can run them in Terminal and paste the output):",
    ...commands(r, scope).map((c) => `  ${c}`),
    `Question: ${QUESTION[scope]}`,
  ];
  return lines.slice(0, 15).join("\n");
}

/** Colors as the tool descriptions name them (US English: "gray"); "info" for plain information. */
export function aiColor(t: Tone | undefined): string {
  return t === undefined ? "info" : t === "grey" ? "gray" : t;
}

/** Items that identify the network or this Mac's public address: never shown to an AI or put in a report. */
export const PRIVATE_IDS = new Set(["network", "access-point", "public-ip", "ip-reputation"]);

/** What the Check Connection AI tool returns: the diagnosis and readings, without network name, access point or public IP. */
export function connectionForAi(model: MainModel, r: Readings) {
  const d = model.diagnosis;
  // Only a test from this network within the last hour says anything about this connection.
  const speed = recentSpeedTest(r);
  return {
    verdict: {
      state: d.state,
      color: aiColor(model.verdict.tone ?? d.tone),
      headline: model.verdict.copyValue,
      meaning: model.verdict.meaning ?? d.meaning,
      steps: model.steps,
    },
    // What the connection means for video calls, gaming, 4K streaming and big downloads (smooth, may stutter, limited).
    activities: model.activities.map((a) => ({
      activity: a.label,
      verdict: a.verdict,
      status: a.text,
      reason: a.reason,
    })),
    // The key numbers, plus the reading behind the verdict (loss, jitter, noise, link rate, a slow line).
    keyNumbers: keyNumbers(r).map((k) => ({ name: k.label, value: k.text, color: aiColor(k.tone) })),
    // The same text as the report and Ask AI: no device names (a Tailscale exit node's name is someone's).
    notices: model.banners.map((b) => ({ notice: b.aiContext, color: aiColor(b.tone) })),
    readings: model.details.map((s) => ({
      section: s.title,
      items: s.items
        .filter((i) => !PRIVATE_IDS.has(i.id))
        .map((i) => ({ name: i.title, value: i.value, color: aiColor(i.tone), status: i.tag })),
    })),
    lastSpeedTest: speed
      ? {
          at: new Date(speed.at).toISOString(),
          downloadMbps: speed.downloadMbps,
          uploadMbps: speed.uploadMbps,
          idleMs: speed.idleMs,
          loadedMs: speed.loadedMs,
          responsiveness: speed.rpm ? `${speed.rpmLabel ?? ""} ${speed.rpm} RPM`.trim() : null,
          bufferbloatGrade: speed.grade,
        }
      : null,
  };
}
