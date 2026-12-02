import type { DnsServerInfo } from "../types";

export interface Resolver {
  nameservers: string[];
  domain: string | null;
  interface: string | null;
  flags: string;
}

/** Parses the first section of `scutil --dns` (the resolvers used for unscoped queries). */
export function parseScutilDns(output: string): Resolver[] {
  const firstSection = output.split(/DNS configuration \(for scoped queries\)/)[0];
  const resolvers: Resolver[] = [];
  for (const block of firstSection.split(/\nresolver #\d+/).slice(1)) {
    const nameservers = [...block.matchAll(/nameserver\[\d+\]\s*:\s*(\S+)/g)].map((m) => m[1]);
    resolvers.push({
      nameservers,
      domain: block.match(/^\s*domain\s*:\s*(\S+)/m)?.[1] ?? null,
      interface: block.match(/if_index\s*:\s*\d+\s*\((\w+)\)/)?.[1] ?? null,
      flags: block.match(/flags\s*:\s*(.+)/)?.[1]?.trim() ?? "",
    });
  }
  return resolvers;
}

/** The resolver that answers ordinary lookups: the first one without a domain and with a nameserver. */
export function defaultResolver(resolvers: Resolver[]): Resolver | null {
  return resolvers.find((r) => !r.domain && r.nameservers.length > 0 && !/mdns/i.test(r.flags)) ?? null;
}

const KNOWN: Record<string, string> = {
  "100.100.100.100": "Tailscale",
  "1.1.1.1": "Cloudflare",
  "1.0.0.1": "Cloudflare",
  "8.8.8.8": "Google",
  "8.8.4.4": "Google",
  "9.9.9.9": "Quad9",
  "149.112.112.112": "Quad9",
  "208.67.222.222": "OpenDNS",
  "208.67.220.220": "OpenDNS",
  "94.140.14.14": "AdGuard",
  "45.90.28.0": "NextDNS",
};

/** Names where the DNS answers come from. Prefers an IPv4 server for the label when there is one. */
export function describeDnsSource(resolver: Resolver | null, gateway: string | null): DnsServerInfo {
  if (!resolver) return { label: "Unknown", server: null };
  const server = resolver.nameservers.find((s) => s.includes(".")) ?? resolver.nameservers[0];
  if (resolver.nameservers.includes("100.100.100.100")) return { label: "Tailscale", server: "100.100.100.100" };
  if (KNOWN[server]) return { label: KNOWN[server], server };
  if (gateway && resolver.nameservers.includes(gateway)) return { label: "Router assigned", server: gateway };
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fe80:|fd)/i.test(server)) return { label: "Local network", server };
  if (resolver.interface?.startsWith("utun")) return { label: "VPN", server };
  return { label: "Custom", server };
}

export interface VpnService {
  name: string;
  type: string;
  connected: boolean;
}

/**
 * Parses `scutil --nc list`:
 * `* (Connected) 44D5… VPN (io.tailscale.ipn.macos) "Tailscale" [VPN:io.tailscale.ipn.macos]`
 */
export function parseScutilNc(output: string): VpnService[] {
  const services: VpnService[] = [];
  for (const line of output.split("\n")) {
    const m = line.match(/^\*?\s*\(([^)]+)\)\s+\S+\s+(.+?)\s+"([^"]+)"\s+\[([^\]]+)\]/);
    if (!m) continue;
    services.push({ connected: m[1] === "Connected", name: m[3], type: m[4] });
  }
  return services;
}

/** Friendly VPN name: Tailscale and WireGuard by bundle id, others by their service name. */
export function vpnName(service: VpnService): string {
  if (/tailscale/i.test(service.type)) return "Tailscale";
  if (/wireguard/i.test(service.type)) return "WireGuard";
  if (/mullvad/i.test(service.type)) return "Mullvad";
  if (/nordvpn/i.test(service.type)) return "NordVPN";
  if (/protonvpn|proton/i.test(service.type)) return "Proton VPN";
  if (/cloudflare|warp/i.test(service.type)) return "Cloudflare WARP";
  // A service name is chosen by whoever set it up ("Acme office – Jane"): it can name a company or a person,
  // and it goes into reports. Unknown products are just "VPN".
  return "VPN";
}
