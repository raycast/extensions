import { execFile } from "node:child_process";
import { networkInterfaces } from "node:os";
import type { Row } from "./rows";

/** This Mac's side of the network, read from macOS. Nothing is sent. */
export interface LocalNetwork {
  interface: string;
  /** What System Settings calls it, such as "Wi-Fi". */
  kind: string | null;
  ipv4: string | null;
  /** A global IPv6 address, when the network gives one. */
  ipv6: string | null;
  router: string | null;
  dns: string[];
  /** The VPN tunnel that carries this Mac's internet traffic, such as "utun4" or "Cloudflare WARP". */
  tunnel: string | null;
}

/** The address Cloudflare WARP gives its tunnel unless an organization sets its own. */
const WARP_IPV4 = "172.16.0.2";

const isTunnel = (name: string) => /^(utun|ipsec|ppp|tun|tap|wg)\d/.test(name);

function run(file: string, args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { timeout: 5000 }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

export function parseState(text: string) {
  const one = (key: string) => text.match(new RegExp(`^\\s*${key} : (\\S+)$`, "m"))?.[1] ?? null;
  const dns = text.match(/ServerAddresses : <array> \{([^}]*)\}/)?.[1] ?? "";
  return {
    primary: one("PrimaryInterface"),
    router: one("Router"),
    dns: [...dns.matchAll(/^\s*\d+ : (\S+)$/gm)].map((m) => m[1]),
  };
}

/** "Wi-Fi" for en0, from `networksetup -listallhardwareports`. */
export function parsePorts(text: string, device: string): string | null {
  const ports = [...text.matchAll(/Hardware Port: (.+)\nDevice: (\S+)/g)];
  return ports.find((m) => m[2] === device)?.[1] ?? null;
}

type Addresses = { address: string; family: string; internal: boolean }[];

export function pickAddresses(addresses: Addresses) {
  const bare = addresses.filter((a) => !a.internal).map((a) => a.address.split("%")[0]);
  return {
    ipv4: bare.find((a) => !a.includes(":") && !a.startsWith("169.254.")) ?? null,
    // Link-local and unique-local addresses say nothing outside this network.
    ipv6: bare.find((a) => a.includes(":") && !/^(fe[89ab]|f[cd])/i.test(a)) ?? null,
  };
}

/** The network this Mac is using, or null when it isn't on one. Throws when macOS doesn't say. */
export async function readLocalNetwork(): Promise<LocalNetwork | null> {
  const state = ["IPv4", "IPv6", "DNS"].map((k) => `show State:/Network/Global/${k}\n`).join("");
  // `route get` asks the Mac which way traffic would go. It sends nothing.
  const [scutil, ports, route4, route6] = await Promise.all([
    run("/usr/sbin/scutil", [], `${state}quit\n`).catch(() => {
      throw new Error("macOS didn't give this Mac's network settings.");
    }),
    // These only add to the answer. `route` also fails when there's no way out, such as no IPv6.
    run("/usr/sbin/networksetup", ["-listallhardwareports"]).catch(() => ""),
    run("/sbin/route", ["-n", "get", "8.8.8.8"]).catch(() => ""),
    run("/sbin/route", ["-n", "get", "-inet6", "2001:4860:4860::8888"]).catch(() => ""),
  ]);
  const { primary, router, dns } = parseState(scutil);
  if (!primary) return null;
  const all = networkInterfaces() as Record<string, Addresses | undefined>;
  const ways = [primary, ...[route4, route6].map((r) => r.match(/interface: (\S+)/)?.[1] ?? "")];
  const tunnel = ways.find(isTunnel) ?? null;
  const warp = tunnel && all[tunnel]?.some((a) => a.address === WARP_IPV4);
  return {
    interface: primary,
    kind: parsePorts(ports, primary) ?? (isTunnel(primary) ? "VPN" : null),
    ...pickAddresses(all[primary] ?? []),
    router,
    dns,
    tunnel: warp ? "Cloudflare WARP" : tunnel,
  };
}

export function localRows(n: LocalNetwork): Row[] {
  const rows: Row[] = [
    {
      id: "tunnel",
      label: "VPN on this Mac",
      value: n.tunnel ? `On (${n.tunnel})` : "Not detected",
    },
    {
      id: "interface",
      label: "Connection",
      value: n.kind ? `${n.kind} (${n.interface})` : n.interface,
    },
  ];
  if (n.ipv4) rows.push({ id: "local-ipv4", label: "Local IP", value: n.ipv4 });
  if (n.ipv6) rows.push({ id: "local-ipv6", label: "IPv6 address", value: n.ipv6 });
  if (n.router) rows.push({ id: "router", label: "Router", value: n.router });
  n.dns.forEach((d, i) => rows.push({ id: `dns-${i}`, label: "DNS server", value: d }));
  return rows;
}
