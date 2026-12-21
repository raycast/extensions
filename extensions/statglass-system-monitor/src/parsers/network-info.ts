// The network a machine is on: its address there, the router, the DNS servers and the Wi-Fi signal. Pure.
import { type Reading, REASON, missing, ok } from "../core/snapshot";
import { splitExtra } from "../remote/extras.sh";

export type WifiLink = {
  iface?: string;
  on: boolean;
  /** dBm, such as -47. */
  rssi?: number;
  noise?: number;
  rateMbps?: number;
  channel?: number;
  /** 2.4, 5 or 6. */
  ghz?: number;
  widthMhz?: number;
  /** 4 to 7, as in "Wi-Fi 6". */
  generation?: number;
};

export type NetworkInfo = {
  /** The interface traffic to the internet leaves by. */
  iface?: string;
  router?: string;
  v4: string[];
  /** Global addresses only. */
  v6: string[];
  dns: string[];
  wifi?: WifiLink;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** CoreWLAN's numbers for band, width and mode. */
const BAND_GHZ: Record<number, number> = { 1: 2.4, 2: 5, 3: 6 };
const WIDTH_MHZ: Record<number, number> = { 1: 20, 2: 40, 3: 80, 4: 160, 5: 320 };
const GENERATION: Record<number, number> = { 4: 4, 5: 5, 6: 6, 7: 7 };

function macWifi(json: string): WifiLink | undefined {
  try {
    const o = JSON.parse(json);
    if (!o || typeof o !== "object" || typeof o.iface !== "string") return undefined;
    const rssi = num(o.rssi);
    // A radio that is on but not joined to anything reports 0.
    const joined = rssi !== undefined && rssi < 0;
    return {
      iface: o.iface,
      on: o.on === true,
      ...(joined
        ? {
            rssi,
            noise: num(o.noise) && o.noise < 0 ? o.noise : undefined,
            rateMbps: num(o.rate) || undefined,
            channel: num(o.channel) || undefined,
            ghz: BAND_GHZ[o.band],
            widthMhz: WIDTH_MHZ[o.width],
            generation: GENERATION[o.mode],
          }
        : {}),
    };
  } catch {
    return undefined;
  }
}

/** `/proc/net/wireless`, with the rate from `iw` when it is installed. */
function linuxWifi(wireless: string, iw: string): WifiLink | undefined {
  const row = wireless
    .split("\n")
    .map((l) => /^\s*(\S+):\s+\S+\s+(-?[\d.]+)\.?\s+(-?[\d.]+)\.?\s+(-?[\d.]+)/.exec(l))
    .find((m) => m);
  if (!row) return undefined;
  const level = Number(row[3]);
  const noise = Number(row[4]);
  const rate = /tx bitrate:\s*([\d.]+)\s*MBit/i.exec(iw)?.[1];
  const freq = Number(/freq:\s*(\d+)/.exec(iw)?.[1]);
  return {
    iface: row[1],
    on: true,
    // Some drivers give a quality out of 100 here instead of dBm.
    rssi: level < 0 && level > -120 ? level : undefined,
    noise: noise < 0 && noise > -120 ? noise : undefined,
    rateMbps: rate ? Number(rate) : undefined,
    ghz: freq ? (freq < 3000 ? 2.4 : freq < 5900 ? 5 : 6) : undefined,
  };
}

const isGlobalV6 = (a: string) => a.includes(":") && !/^(fe80|::1$)/i.test(a);

function macAddresses(ifconfig: string): { v4: string[]; v6: string[] } {
  const v4: string[] = [];
  const v6: string[] = [];
  for (const line of ifconfig.split("\n")) {
    const a = /^\s*inet (\d+\.\d+\.\d+\.\d+)/.exec(line)?.[1];
    if (a) v4.push(a);
    // A temporary address changes every day, so the lasting one is the one worth knowing.
    const b = /^\s*inet6 ([0-9a-f:]+)(?:%\S+)?\s.*$/i.exec(line);
    if (b && isGlobalV6(b[1]) && !/\b(temporary|deprecated)\b/.test(line)) v6.push(b[1]);
  }
  return { v4, v6 };
}

/** `ip -o addr show`, for the interface the default route uses. */
function linuxAddresses(text: string, iface: string | undefined): { v4: string[]; v6: string[] } {
  const v4: string[] = [];
  const v6: string[] = [];
  for (const line of text.split("\n")) {
    const m = /^\d+:\s+(\S+?)(?:@\S+)?\s+inet(6?)\s+([0-9a-f.:]+)\//i.exec(line);
    if (!m || (iface && m[1] !== iface) || m[1] === "lo") continue;
    if (!m[2]) v4.push(m[3]);
    else if (isGlobalV6(m[3]) && !/\b(temporary|deprecated)\b/.test(line)) v6.push(m[3]);
  }
  return { v4, v6 };
}

/** The servers that answer names in general, not the ones for one domain such as a tailnet's. */
export function macDns(scutil: string): string[] {
  const resolvers = scutil.split(/\n(?=resolver #\d+)/).filter((r) => r.startsWith("resolver #"));
  const servers = (r: string) => [...r.matchAll(/nameserver\[\d+\]\s*:\s*(\S+)/g)].map((m) => m[1]);
  const general = resolvers.filter((r) => !/^\s*domain\s*:/m.test(r) && servers(r).length);
  const main = general.find((r) => !/flags\s*:.*Supplemental/.test(r)) ?? general[0];
  return main ? servers(main) : [];
}

function linuxDns(resolvConf: string, resolved: string | undefined): string[] {
  const listed = [...resolvConf.matchAll(/^nameserver\s+(\S+)/gm)].map((m) => m[1]);
  if (resolved && listed.every((a) => a === "127.0.0.53")) {
    const real = resolved
      .split("\n")
      .flatMap((l) =>
        l.split(":").length > 1
          ? l
              .slice(l.indexOf(":") + 1)
              .trim()
              .split(/\s+/)
          : [],
      )
      .filter((a) => /^[0-9a-f.:]+$/i.test(a) && a.length > 2);
    if (real.length) return [...new Set(real)];
  }
  return listed;
}

/** IPv4 first: it is shorter, and the one people type. */
const v4First = (list: string[]) => [...list].sort((a, b) => Number(a.includes(":")) - Number(b.includes(":")));

export function parseNetworkInfo(stdout: string): Reading<NetworkInfo> {
  const out = splitExtra(stdout, "network");
  if (!out?.complete) return missing(REASON.unreadable);
  const s = (name: string) => out.sections.get(name) ?? "";
  if (out.system === "Darwin") {
    const route = s("route");
    const iface = /interface:\s*(\S+)/.exec(route)?.[1];
    return ok({
      iface,
      router: /gateway:\s*(\S+)/.exec(route)?.[1],
      ...macAddresses(s("addr")),
      dns: v4First(macDns(s("dns"))),
      wifi: macWifi(s("wifi")),
    });
  }
  const route = s("route");
  const iface = /\bdev\s+(\S+)/.exec(route)?.[1];
  return ok({
    iface,
    router: /^default via (\S+)/m.exec(route)?.[1],
    ...linuxAddresses(s("addr"), iface),
    dns: v4First(linuxDns(s("dns"), out.sections.get("resolved"))),
    wifi: linuxWifi(s("wifi"), s("iw")),
  });
}

/** Words for the signal, from the usual rule of thumb for dBm. */
export function signalWord(rssi: number): string {
  return rssi >= -55 ? "Excellent" : rssi >= -65 ? "Good" : rssi >= -75 ? "Fair" : "Weak";
}
/** How full the signal bar is: -90 dBm and below is empty, -30 and above is full. */
export const signalFill = (rssi: number) => Math.max(0, Math.min(1, (rssi + 90) / 60));
