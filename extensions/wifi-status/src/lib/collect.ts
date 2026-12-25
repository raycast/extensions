import { lookup } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { access } from "node:fs/promises";
import { analyzeChannels } from "./channels";
import { wifiInterface } from "./fixes";
import { networkKey, sameNetwork } from "./network";
import { isTunnel } from "./diagnose";
import { BIN, TAILSCALE_CLI, type Exec } from "./exec";
import {
  CURL_WRITE_OUT,
  parseCurl,
  parseCymruAsName,
  parseCymruOrigin,
  parseDigShort,
  parseTrace,
  isCaptivePortalSuccess,
  parseDigQuery,
} from "./parse/curl";
import { nameApps, parseBundleNames, parseLsof } from "./parse/lsof";
import { parseNetstat, summarizeConnections, type TcpConnection } from "./parse/netstat";
import { parseFragNeeded, parsePing, pingSucceeded, summarizeMtu } from "./parse/ping";
import { parseArp, parseDefaultRouteInterfaces, parseRouteGet } from "./parse/route";
import { defaultResolver, describeDnsSource, parseScutilDns, parseScutilNc, vpnName } from "./parse/scutil";
import { parseTailscaleIps, parseTailscaleStatus } from "./parse/tailscale";
import { isIpv4, isIpv6, parseGetifaddr, parseIfconfig, parseScutilGet, pickIpv6 } from "./parse/ifconfig";
import { normalizeNetworks, normalizeSnapshot, runSwift } from "./swift";
import type {
  AddressReading,
  CaptiveReading,
  ConnectionsReading,
  DefaultRoute,
  DnsReading,
  Ipv6Reading,
  MtuReading,
  NamesResult,
  NearbyNetwork,
  PingStats,
  PublicIpReading,
  Readings,
  SpeedResult,
  TailscaleInfo,
  TrafficReading,
  VpnReading,
  WiFiSnapshot,
} from "./types";

export interface CollectContext {
  exec: Exec;
  /** Path of the compiled Swift helper. */
  swiftBinary: string;
  internetTarget: string;
  /** Network names through the helper app; null when not allowed or not available. */
  names?: () => Promise<NamesResult | null>;
  /** The newest speed test on this network (the salted network key), or null. */
  lastSpeedTest?: (networkKey: string | null) => Promise<SpeedResult | null>;
}

/** Which of the slower checks to run in this refresh; the rest is carried over from `previous`. */
export interface CollectPlan {
  /** netstat + lsof (about 1 s). */
  connections: boolean;
  /** DNS source and consistency, VPN, captive portal (about 1 s, network). */
  medium: boolean;
  /** MTU, public IP and provider (a few seconds, network). */
  slow: boolean;
  /** Network name via the helper app. */
  names: boolean;
  /** Nearby networks (3-7 s). */
  scan: boolean;
  /** Pings per target; 10 at 0.2 s takes 2 seconds. */
  pingCount: number;
}

export const FULL_PLAN: CollectPlan = {
  connections: true,
  medium: true,
  slow: true,
  names: true,
  scan: true,
  pingCount: 10,
};

async function safe<T>(errors: Record<string, string>, key: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (error) {
    errors[key] = error instanceof Error ? error.message : String(error);
    return null;
  }
}

export async function getWifi(ctx: CollectContext): Promise<WiFiSnapshot | null> {
  return normalizeSnapshot(await runSwift<Partial<WiFiSnapshot>>(ctx.exec, ctx.swiftBinary, "wifiSnapshot", [], 5000));
}

export async function scanNetworks(ctx: CollectContext): Promise<NearbyNetwork[]> {
  return normalizeNetworks(
    await runSwift<Partial<NearbyNetwork>[]>(ctx.exec, ctx.swiftBinary, "scanNetworks", [], 20_000),
  );
}

/**
 * The default route decides which network carries traffic (`interface`). When a VPN tunnel holds it, the
 * physical port beneath is the first one with its own (scoped) default route, and the router is that
 * port's gateway: so Ethernet + VPN is still "on Ethernet", and the router is never the VPN's address.
 */
export async function getRoute(exec: Exec, wifiInterface: string | null): Promise<DefaultRoute> {
  const plain = parseRouteGet((await exec(BIN.route, ["-n", "get", "default"], { timeoutMs: 3000 })).stdout);
  if (!plain.interface || !isTunnel(plain.interface)) return { ...plain, physical: plain.interface };
  const defaults = parseDefaultRouteInterfaces(
    (await exec(BIN.netstat, ["-rn", "-f", "inet"], { timeoutMs: 3000 })).stdout,
  );
  const physical = defaults.find((i) => /^en\d+$/.test(i)) ?? wifiInterface;
  if (!physical) return { ...plain, physical: null };
  const scoped = parseRouteGet(
    (await exec(BIN.route, ["-n", "get", "-ifscope", physical, "default"], { timeoutMs: 3000 })).stdout,
  );
  return { gateway: scoped.gateway, interface: plain.interface, physical };
}

export async function getGatewayMac(exec: Exec, gateway: string | null): Promise<string | null> {
  if (!gateway || !/^\d+\.\d+\.\d+\.\d+$/.test(gateway)) return null;
  return parseArp((await exec(BIN.arp, ["-n", gateway], { timeoutMs: 3000 })).stdout);
}

export async function ping(exec: Exec, target: string, count = 10): Promise<PingStats> {
  // -i 0.2: five per second (allowed without root on macOS). -t: overall timeout in seconds.
  const timeout = Math.ceil(count * 0.2) + 2;
  const result = await exec(BIN.ping, ["-n", "-c", String(count), "-i", "0.2", "-t", String(timeout), target], {
    timeoutMs: (timeout + 2) * 1000,
  });
  return parsePing(result.stdout, target);
}

const STABLE_NAME = "one.one.one.one";

/**
 * Times a lookup of a random name under example.com (so no cache can answer it) against the resolver the
 * system uses. Any answer counts, NXDOMAIN included; no answer within 2 seconds, or no resolver at all, is
 * a failure. (Node's getaddrinfo can't be used: it reports "no resolver" with the same error as NXDOMAIN.)
 */
export async function measureDnsLookup(
  exec: Exec,
  server: string | null,
): Promise<{ ms: number | null; failed: boolean }> {
  // No usable server address: not measured (grey), never "DNS fails".
  if (!server || !IP_LITERAL.test(server)) return { ms: null, failed: false };
  const name = `wfs-${randomBytes(6).toString("hex")}.example.com`;
  const r = await exec(BIN.dig, ["+tries=1", "+time=2", `@${server}`, "-q", name, "-t", "A"], { timeoutMs: 4000 });
  const q = parseDigQuery(r.stdout);
  return q.answered ? { ms: q.ms, failed: false } : { ms: null, failed: true };
}

/** A lookup the resolver can answer from its cache: the second of two queries for example.com. */
async function cachedLookup(exec: Exec, server: string): Promise<number | null> {
  if (!IP_LITERAL.test(server)) return null;
  const q = () =>
    exec(BIN.dig, ["+tries=1", "+time=2", `@${server}`, "-q", "example.com", "-t", "A"], { timeoutMs: 4000 });
  await q();
  const second = parseDigQuery((await q()).stdout);
  return second.answered ? second.ms : null;
}

export async function systemAnswer(name: string, family: 0 | 4 | 6 = 4): Promise<string[]> {
  const answers = await withTimeout(lookup(name, { all: true, family }), 3000);
  return answers.map((a) => a.address).sort();
}

export async function digAnswer(exec: Exec, name: string, server: string, type: "A" | "AAAA" = "A"): Promise<string[]> {
  if (!IP_LITERAL.test(server)) return [];
  const r = await exec(BIN.dig, ["+short", "+time=2", "+tries=1", `@${server}`, "-q", name, "-t", type], {
    timeoutMs: 5000,
  });
  return parseDigShort(r.stdout);
}

export async function getDns(exec: Exec, gateway: string | null, withConsistency: boolean): Promise<DnsReading> {
  const scutil = await exec(BIN.scutil, ["--dns"], { timeoutMs: 3000 });
  const resolver = defaultResolver(parseScutilDns(scutil.stdout));
  const source = describeDnsSource(resolver, gateway);
  // dig needs a reachable address: IPv4 first, and no link-local IPv6 (it would need a zone).
  const server =
    resolver?.nameservers.find((n) => /^\d+\.\d+\.\d+\.\d+$/.test(n)) ??
    resolver?.nameservers.find((n) => !/^fe80/i.test(n)) ??
    null;
  // scutil failing, or a resolver dig can't reach (link-local IPv6 only), is a tool limit: not measured.
  const usable = scutil.code === 0 && (server !== null || !resolver);
  const timing = usable ? await measureDnsLookup(exec, server) : { ms: null, failed: false };
  let consistent: boolean | null = null;
  let sys: string[] = [];
  let pub: string[] = [];
  let cachedMs: number | null = null;
  let compare: DnsReading["compare"];
  if (withConsistency) {
    // Same answer as Google? Plus: how fast is a cached lookup, and how fast are other resolvers uncached.
    const [s1, p1, cached, cf, gg] = await Promise.all([
      systemAnswer(STABLE_NAME).catch(() => [] as string[]),
      digAnswer(exec, STABLE_NAME, "8.8.8.8"),
      server ? cachedLookup(exec, server) : Promise.resolve(null),
      measureDnsLookup(exec, "1.1.1.1"),
      measureDnsLookup(exec, "8.8.8.8"),
    ]);
    [sys, pub] = [s1, p1];
    if (sys.length && pub.length) consistent = sys.join() === pub.join();
    cachedMs = cached;
    compare = [
      { label: "Cloudflare", server: "1.1.1.1", ms: cf.ms },
      { label: "Google", server: "8.8.8.8", ms: gg.ms },
    ];
  }
  return {
    source,
    lookupMs: timing.ms,
    failed: timing.failed,
    consistent,
    systemAnswer: sys,
    publicAnswer: pub,
    cachedMs,
    compare,
  };
}

export async function getTcpConnections(exec: Exec): Promise<TcpConnection[]> {
  // -l prints IPv6 addresses in full; without it netstat cuts them ("2606:4700:10::ac.443").
  const r = await exec(BIN.netstat, ["-anl", "-p", "tcp"], { timeoutMs: 5000 });
  // A failed or empty run is "not measured", never "0 connections".
  if (r.code !== 0 || !/Active Internet connections/.test(r.stdout))
    throw new Error(`netstat failed: ${r.stderr.trim() || `exit ${r.code}`}`);
  return parseNetstat(r.stdout);
}

export async function getConnections(exec: Exec): Promise<ConnectionsReading> {
  const [rows, lsof] = await Promise.all([
    getTcpConnections(exec),
    // +c 0: full command names ("Google Chrome Helper", not "Google Ch").
    exec(BIN.lsof, ["+c", "0", "-i", "-n", "-P"], { timeoutMs: 8000 }),
  ]);
  // Name each app by its bundle (Dia's helpers are just "Browser"): one ps for the busiest few.
  const apps = parseLsof(lsof.stdout).slice(0, 8);
  const pids = [...new Set(apps.flatMap((a) => a.pids ?? []))].slice(0, 200);
  const ps = pids.length ? await exec(BIN.ps, ["-o", "pid=,comm=", "-p", pids.join(",")], { timeoutMs: 3000 }) : null;
  const named = nameApps(apps, parseBundleNames(ps?.stdout ?? ""));
  return { ...summarizeConnections(rows), topApps: named.slice(0, 5) };
}

/**
 * MTU with "don't fragment" (`-D` on macOS; `-M do` is Linux). 1472 bytes of payload + 28 bytes of headers
 * = 1500. When that fails, smaller common sizes find the largest that works.
 */
export async function measureMtu(exec: Exec, target = "8.8.8.8"): Promise<MtuReading> {
  const ping = async (size: number) => {
    const r = await exec(BIN.ping, ["-n", "-D", "-s", String(size), "-c", "1", "-t", "2", target], { timeoutMs: 4000 });
    return r.stdout + r.stderr;
  };
  // First a small don't-fragment ping: if even that gets no answer, nothing can be said about the MTU.
  const small = await ping(56);
  const full = [await ping(1472)];
  if (!pingSucceeded(full[0])) full.push(await ping(1472)); // one retry: one lost packet is no black hole
  const smaller: Record<number, string> = {};
  if (!full.some(pingSucceeded) && pingSucceeded(small)) {
    const reported = full.map(parseFragNeeded).find((m) => m !== null) ?? null;
    const candidates = [reported ? reported - 28 : null, 1464, 1452, 1432, 1424, 1372, 1252].filter(
      (v): v is number => v !== null && v < 1472,
    );
    for (const size of [...new Set(candidates)]) {
      smaller[size] = await ping(size);
      if (pingSucceeded(smaller[size])) break;
    }
  }
  return summarizeMtu(small, full, smaller);
}

/** An IPv4 or IPv6 address, as the system reports router and DNS server addresses. */
const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:]+(%[a-z0-9]+)?)$/i;

/** The second internet target: Google's 8.8.8.8, or Cloudflare's 1.1.1.1 when 8.8.8.8 is the main one. */
export function secondTarget(main: string): string {
  return main === "8.8.8.8" ? "1.1.1.1" : "8.8.8.8";
}

/**
 * The better of two internet pings first: answered before silent, then less loss, then the lower average. One
 * blocked or slow target (some networks drop pings to 1.1.1.1) never decides alone.
 */
export function betterPing(a: PingStats | null, b: PingStats | null): [PingStats | null, PingStats | null] {
  if (!a || !b) return [a ?? b, a && b ? b : null];
  const score = (p: PingStats) => [p.received > 0 ? 0 : 1, p.lossPct, p.avg ?? Infinity];
  const [sa, sb] = [score(a), score(b)];
  for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] < sb[i] ? [a, b] : [b, a];
  return [a, b];
}

/** Bytes in and out on one port from `netstat -ib -I <port>` (its Link row; counted from the right). */
export function parseNetstatBytes(text: string, iface: string): { inBytes: number; outBytes: number } | null {
  for (const line of text.split("\n")) {
    const cols = line.trim().split(/\s+/);
    if (cols[0] !== iface || !cols[2]?.startsWith("<Link#")) continue;
    // Name Mtu Network [Address] Ipkts Ierrs Ibytes Opkts Oerrs Obytes [Coll]: the address may be missing.
    const nums = cols.slice(3).filter((c) => /^\d+$/.test(c) || c === "-");
    const n = nums.length;
    const inBytes = Number(nums[n - 5]);
    const outBytes = Number(nums[n - 2]);
    if (n >= 7 && Number.isFinite(inBytes) && Number.isFinite(outBytes)) return { inBytes, outBytes };
  }
  return null;
}

async function getTraffic(exec: Exec, iface: string): Promise<TrafficReading | null> {
  if (!/^[a-z]+\d+$/.test(iface)) return null;
  const out = await exec(BIN.netstat, ["-ibn", "-I", iface], { timeoutMs: 3000 });
  const b = parseNetstatBytes(out.stdout, iface);
  return b ? { iface, ...b, at: Date.now(), inMbps: null, outMbps: null } : null;
}

/**
 * Megabits per second between two counter readings of the same port. Null for the first reading, another
 * port, or counters that went back (the interface restarted).
 */
export function trafficRate(prev: TrafficReading | null, cur: TrafficReading): TrafficReading {
  const dt = prev ? (cur.at - prev.at) / 1000 : 0;
  const dIn = prev ? cur.inBytes - prev.inBytes : -1;
  const dOut = prev ? cur.outBytes - prev.outBytes : -1;
  if (!prev || prev.iface !== cur.iface || dt <= 0 || dIn < 0 || dOut < 0)
    return { ...cur, inMbps: null, outMbps: null };
  const mbps = (bytes: number) => Math.round(((bytes * 8) / dt / 1e6) * 100) / 100;
  return { ...cur, inMbps: mbps(dIn), outMbps: mbps(dOut) };
}

/**
 * IPv6 works when Cloudflare answers over IPv6 (one small request, once a minute). Its answer names the
 * public IPv6 address the request came from: kept for Addresses only.
 */
export async function checkIpv6(exec: Exec): Promise<Ipv6Reading> {
  const out = await exec(
    BIN.curl,
    ["-q", "-6", "-s", "--max-time", "4", "https://[2606:4700:4700::1111]/cdn-cgi/trace"],
    {
      timeoutMs: 6000,
    },
  );
  const ip = out.code === 0 ? parseTrace(out.stdout).ip : undefined;
  return isIpv6(ip) ? { works: true, ip: ip.toLowerCase() } : { works: false, ip: null };
}

export async function getPublicIp(exec: Exec): Promise<PublicIpReading> {
  const trace = parseTrace(
    (await exec(BIN.curl, ["-q", "-s", "--max-time", "5", "https://1.1.1.1/cdn-cgi/trace"], { timeoutMs: 7000 }))
      .stdout,
  );
  const ip = trace.ip ?? null;
  if (!ip || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return { ip, provider: null, asn: null, country: trace.loc ?? null };
  // Team Cymru's IP-to-ASN service over DNS: no extra web service sees the address.
  const reversed = ip.split(".").reverse().join(".");
  const origin = parseCymruOrigin(
    (
      await exec(BIN.dig, ["+short", "+time=2", "+tries=1", "-t", "TXT", "-q", `${reversed}.origin.asn.cymru.com`], {
        timeoutMs: 4000,
      })
    ).stdout,
  );
  let provider: string | null = null;
  if (origin) {
    provider = parseCymruAsName(
      (
        await exec(BIN.dig, ["+short", "+time=2", "+tries=1", "-t", "TXT", "-q", `AS${origin.asn}.asn.cymru.com`], {
          timeoutMs: 4000,
        })
      ).stdout,
    );
  }
  return { ip, provider, asn: origin ? `AS${origin.asn}` : null, country: trace.loc ?? origin?.country ?? null };
}

/** `tailscale status --json` from the first CLI that exists, or null (not installed, not running, no JSON). */
async function tailscaleStatusJson(exec: Exec): Promise<string | null> {
  for (const cli of TAILSCALE_CLI) {
    const exists = await access(cli).then(
      () => true,
      () => false,
    );
    if (!exists) continue;
    const r = await exec(cli, ["status", "--json"], { timeoutMs: 4000 });
    if (r.code !== 0 || !r.stdout.trim().startsWith("{")) return null;
    return r.stdout;
  }
  return null;
}

async function getTailscale(exec: Exec): Promise<TailscaleInfo | null> {
  const json = await tailscaleStatusJson(exec);
  return json ? parseTailscaleStatus(json) : null;
}

/** A port name such as en0 or en7: anything else is never passed to a command. */
const PORT = /^[a-z]{1,10}\d{1,3}$/;

/** This Mac's IPv4 address on `port` (`ipconfig getifaddr`), or null. */
export async function localIpv4(exec: Exec, port: string | null): Promise<string | null> {
  if (!port || !PORT.test(port)) return null;
  return parseGetifaddr((await exec(BIN.ipconfig, ["getifaddr", port], { timeoutMs: 3000 })).stdout);
}

/** The public IPv4 address only (one request to 1.1.1.1's trace, no provider lookup): for a copy on request. */
export async function publicIpv4(exec: Exec): Promise<string | null> {
  const ip = parseTrace(
    (await exec(BIN.curl, ["-q", "-s", "--max-time", "5", "https://1.1.1.1/cdn-cgi/trace"], { timeoutMs: 7000 }))
      .stdout,
  ).ip;
  return isIpv4(ip) ? ip : null;
}

/**
 * Every address of this Mac on `port`: IPv4 and IPv6, hardware address, Bonjour and computer name, the DNS
 * servers in use and Tailscale's addresses. Local commands only (no network), run when Addresses is selected.
 */
export async function getAddresses(exec: Exec, port: string | null): Promise<AddressReading> {
  const okPort = port && PORT.test(port) ? port : null;
  const [ifconfig, v4, local, computer, dns, tailscale] = await Promise.all([
    okPort ? exec(BIN.ifconfig, [okPort], { timeoutMs: 3000 }).then((r) => parseIfconfig(r.stdout)) : null,
    localIpv4(exec, okPort),
    exec(BIN.scutil, ["--get", "LocalHostName"], { timeoutMs: 3000 }).then((r) =>
      r.code === 0 ? parseScutilGet(r.stdout) : null,
    ),
    exec(BIN.scutil, ["--get", "ComputerName"], { timeoutMs: 3000 }).then((r) =>
      r.code === 0 ? parseScutilGet(r.stdout) : null,
    ),
    exec(BIN.scutil, ["--dns"], { timeoutMs: 3000 }).then((r) => defaultResolver(parseScutilDns(r.stdout))),
    tailscaleStatusJson(exec).then((json) => (json ? parseTailscaleIps(json) : null)),
  ]);
  return {
    at: Date.now(),
    port: okPort,
    localIpv4: v4 ?? ifconfig?.ipv4[0] ?? null,
    localIpv6: ifconfig ? pickIpv6(ifconfig.ipv6) : null,
    mac: ifconfig?.mac ?? null,
    localHostName: local,
    computerName: computer,
    dnsServers: [...new Set(dns?.nameservers ?? [])],
    tailscale,
  };
}

async function getVpn(exec: Exec, route: DefaultRoute): Promise<VpnReading> {
  const [nc, routes] = await Promise.all([
    exec(BIN.scutil, ["--nc", "list"], { timeoutMs: 3000 }),
    exec(BIN.netstat, ["-rn", "-f", "inet"], { timeoutMs: 3000 }),
  ]);
  const connected = parseScutilNc(nc.stdout).filter((s) => s.connected);
  const tunnelDefault = parseDefaultRouteInterfaces(routes.stdout).some((i) => isTunnel(i));
  const fullTunnel = isTunnel(route.interface);
  const service = connected[0];
  const name = service ? vpnName(service) : fullTunnel ? "VPN" : null;
  const tailscale = name === "Tailscale" || (!name && tunnelDefault) ? await getTailscale(exec) : null;
  const active = Boolean(service) || fullTunnel || Boolean(tailscale?.running);
  return { active, name: name ?? (tailscale?.running ? "Tailscale" : null), fullTunnel, tailscale };
}

/** Apple's own captive-portal check: anything but its "Success" page means a login page is in the way. */
export async function checkCaptive(exec: Exec): Promise<CaptiveReading> {
  const r = await exec(
    BIN.curl,
    [
      "-q",
      "--proto",
      "=http,https",
      "-s",
      "--max-time",
      "5",
      "-w",
      "\n__WFS__%{http_code} %{redirect_url}",
      "http://captive.apple.com/hotspot-detect.html",
    ],
    { timeoutMs: 7000 },
  );
  const [body, meta = ""] = r.stdout.split("\n__WFS__");
  const [code, redirect] = meta.trim().split(/\s+/);
  if (r.code !== 0 || !code || code === "000") return { checked: false, portal: false, loginUrl: null };
  // A firewall's block page (4xx/5xx) is not a login page: the check says nothing then.
  if (Number(code) >= 400) return { checked: false, portal: false, loginUrl: null };
  const portal = !isCaptivePortalSuccess(body);
  return {
    checked: true,
    portal,
    // The hotspot chooses this URL: only http(s) is ever opened (S4).
    loginUrl: portal ? safeLoginUrl(redirect) : null,
  };
}

/**
 * One HTTPS request, its status, time and address. Redirects are never followed (a 3xx answer means the site
 * answers; following one could lead anywhere, the local network included). `pin` sends the request to the address
 * the check already looked up (curl --resolve), so curl never resolves the name again on its own.
 */
export async function httpStatus(exec: Exec, url: string, pin?: { host: string; addresses: readonly string[] }) {
  if (pin && (!pin.addresses.length || !pin.addresses.every((a) => isIpv4(a) || isIpv6(a))))
    throw new Error(`Not an IP address: ${pin.addresses.join(", ")}`);
  const r = await exec(
    BIN.curl,
    [
      // -q first: the user's ~/.curlrc never changes the check (it could turn on -L).
      "-q",
      "-s",
      "-o",
      "/dev/null",
      "-w",
      CURL_WRITE_OUT,
      "--max-time",
      "10",
      "-A",
      "Mozilla/5.0",
      ...(pin ? resolvePins(pin.host, pin.addresses) : []),
      url,
    ],
    { timeoutMs: 12_000 },
  );
  return parseCurl(r.stdout, r.code);
}

/**
 * curl's --resolve for both ports: host:port:addresses, every address the lookup gave (IPv6 in brackets), so curl
 * falls back to the next one when a server doesn't answer, without looking the name up again.
 */
export function resolvePins(host: string, addresses: string | readonly string[]): string[] {
  const list = (typeof addresses === "string" ? [addresses] : addresses).map((a) => (isIpv6(a) ? `[${a}]` : a));
  return ["--resolve", `${host}:443:${list.join(",")}`, "--resolve", `${host}:80:${list.join(",")}`];
}

/** Networks overlapping our channel at our width, without our own: the same measure as Channel Scan. */
export function countOnChannel(networks: NearbyNetwork[], wifi: WiFiSnapshot | null): number | null {
  // An empty scan (failed or nothing heard, not even our own network) proves nothing.
  if (!wifi?.channel || !wifi.band || networks.length === 0) return null;
  return analyzeChannels(networks, wifi).current?.overlapping ?? null;
}

/** One refresh. Parts not in `plan` are carried over from `previous`. */
export async function collect(ctx: CollectContext, previous: Readings | null, plan: CollectPlan): Promise<Readings> {
  const errors: Record<string, string> = {};
  const { exec } = ctx;
  const wifi = await safe(errors, "wifi", () => getWifi(ctx));
  // Without Wi-Fi readings, still know which port is Wi-Fi, so a Wi-Fi user is never shown as "on Ethernet".
  const wifiPort = wifi?.interfaceName ?? (await wifiPortOf(exec));
  const route = (await safe(errors, "route", () => getRoute(exec, wifi?.interfaceName ?? null))) ?? {
    gateway: null,
    interface: null,
  };
  // A different router means a different network: nothing carried over from the previous one applies.
  if (previous && previous.route.gateway !== route.gateway) {
    plan = { ...plan, medium: true, connections: true, names: true };
    previous = { ...previous, mtu: null, publicIp: null, networksOnChannel: null, gatewayMac: null, names: null };
  }

  const otherTarget = secondTarget(ctx.internetTarget);
  const port = route.physical ?? route.interface;
  const [router, primary, other, counters, ipv6, gatewayMac, dns, connections, vpn, captive, mtu, publicIp, names] =
    await Promise.all([
      // Only an IP address from the routing table is pinged (never a value ping could read otherwise).
      route.gateway && IP_LITERAL.test(route.gateway)
        ? safe(errors, "router", () => ping(exec, route.gateway!, plan.pingCount))
        : null,
      safe(errors, "internet", () => ping(exec, ctx.internetTarget, plan.pingCount)),
      // A second target, so one blocked or slow target doesn't decide alone.
      safe(errors, "internet2", () => ping(exec, otherTarget, plan.pingCount)),
      port ? safe(errors, "traffic", () => getTraffic(exec, port)) : null,
      plan.slow ? safe(errors, "ipv6", () => checkIpv6(exec)) : (previous?.ipv6 ?? null),
      plan.medium || !previous ? safe(errors, "arp", () => getGatewayMac(exec, route.gateway)) : previous.gatewayMac,
      safe(errors, "dns", () => getDns(exec, route.gateway, plan.medium)).then((d) =>
        d && !plan.medium && previous?.dns
          ? {
              ...d,
              consistent: previous.dns.consistent,
              systemAnswer: previous.dns.systemAnswer,
              publicAnswer: previous.dns.publicAnswer,
              // Measured on medium refreshes only: kept in between, so the card and the fix don't flicker.
              cachedMs: previous.dns.cachedMs,
              compare: previous.dns.compare,
            }
          : d,
      ),
      plan.connections ? safe(errors, "connections", () => getConnections(exec)) : (previous?.connections ?? null),
      plan.medium ? safe(errors, "vpn", () => getVpn(exec, route)) : (previous?.vpn ?? null),
      plan.medium ? safe(errors, "captive", () => checkCaptive(exec)) : (previous?.captive ?? null),
      plan.slow ? safe(errors, "mtu", () => measureMtu(exec)) : (previous?.mtu ?? null),
      plan.slow ? safe(errors, "publicIp", () => getPublicIp(exec)) : (previous?.publicIp ?? null),
      plan.names && ctx.names ? safe(errors, "names", () => ctx.names!()) : (previous?.names ?? null),
    ]);

  // A scan takes the radio off its channel for seconds, which would show up as ping spikes: it runs only
  // after the pings are done.
  const scan = plan.scan && wifi?.associated ? await safe(errors, "scan", () => scanNetworks(ctx)) : null;

  // Same router address, different router (its hardware address changed): a new network too. What was
  // carried over from the old one is dropped; the next refreshes measure it again.
  const switched = Boolean(previous && !sameNetwork(previous, { route, gatewayMac }));
  // This network's own newest speed test (another network's never stands in for it).
  const key = networkKey({ gatewayMac, route, names, wifi });
  const lastSpeedTest = ctx.lastSpeedTest
    ? await safe(errors, "speedTest", () => ctx.lastSpeedTest!(key))
    : (previous?.lastSpeedTest ?? null);
  const [internet, internetOther] = betterPing(primary, other);
  return {
    at: Date.now(),
    wifi,
    wifiPort,
    names: switched && !plan.names ? null : names,
    route,
    gatewayMac,
    router,
    internet,
    internetOther,
    ipv6: switched && !plan.slow ? null : ipv6,
    traffic: counters ? trafficRate(previous?.traffic ?? null, counters) : null,
    session: previous?.session ?? null,
    dns,
    connections,
    mtu: switched ? null : mtu,
    publicIp: switched ? null : publicIp,
    vpn,
    captive,
    networksOnChannel: scan ? countOnChannel(scan, wifi) : switched ? null : (previous?.networksOnChannel ?? null),
    lastSpeedTest,
    errors,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** The Wi-Fi hardware port from `networksetup -listallhardwareports`, or null. */
async function wifiPortOf(exec: Exec): Promise<string | null> {
  return wifiInterface(exec).catch(() => null);
}

/**
 * The login page a hotspot redirects to comes from an untrusted network: only http(s) URLs are opened, never
 * file:, smb:, app or settings links. Anything else falls back to Apple's check page.
 */
export function safeLoginUrl(redirect: string | undefined): string {
  const fallback = "http://captive.apple.com/hotspot-detect.html";
  if (!redirect) return fallback;
  try {
    const u = new URL(redirect);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : fallback;
  } catch {
    return fallback;
  }
}
