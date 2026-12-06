import { createHash } from "node:crypto";
import type { Readings } from "./types";

/**
 * Identifies the network for speed-test history: the router's hardware address when known (stable and
 * readable without Location), else its IP address plus the network name.
 */
export function networkKey(r: Pick<Readings, "gatewayMac" | "route" | "names" | "wifi">): string | null {
  const basis = r.gatewayMac ?? (r.route.gateway ? `${r.route.gateway}|${r.names?.ssid ?? r.wifi?.ssid ?? ""}` : null);
  // Salted per install, like the fingerprint: the router's hardware address is not stored in clear.
  return basis ? createHash("sha256").update(`${networkSalt}|${basis}`).digest("hex").slice(0, 16) : null;
}

/**
 * The same network as before: the same router address and, when both are known, the same router hardware
 * address (two networks can share 192.168.178.1).
 */
export function sameNetwork(
  a: Pick<Readings, "route" | "gatewayMac">,
  b: Pick<Readings, "route" | "gatewayMac">,
): boolean {
  if (a.route.gateway !== b.route.gateway) return false;
  return !a.gatewayMac || !b.gatewayMac || a.gatewayMac === b.gatewayMac;
}

let networkSalt = "";
/** Set once from storage (`loadSalt`) before any key is computed or compared. */
export function setNetworkSalt(salt: string) {
  networkSalt = salt;
}

/** What the menu bar compares to notice that you joined a network: router, its address, access point, name. */
export function networkFingerprint(r: Pick<Readings, "gatewayMac" | "route" | "names" | "wifi">, salt = ""): string {
  // Each part is stored only as a salted hash: LocalStorage holds no router address, MAC or name in clear.
  return [r.route.gateway, r.gatewayMac, r.names?.bssid ?? r.wifi?.bssid, r.names?.ssid ?? r.wifi?.ssid]
    .map((v) => (v ? createHash("sha256").update(`${salt}|${v}`).digest("hex").slice(0, 12) : ""))
    .join("|");
}

/**
 * True when the network changed. A part that is unknown on either side (names before Location was allowed)
 * doesn't count, so allowing Location never looks like joining a new network.
 */
export function fingerprintChanged(previous: string, current: string): boolean {
  const a = previous.split("|");
  const b = current.split("|");
  return a.some((v, i) => v !== "" && (b[i] ?? "") !== "" && v !== b[i]);
}

/**
 * The readings without what identifies the network or its people, for Raycast's on-disk cache (menu bar):
 * no network name, access point, router hardware address, public IP (v4 or v6), VPN device name or login page URL. The
 * router's local address (192.168.x.x) stays: it is shared by millions of networks.
 */
export function forCache(r: Readings): Readings {
  return {
    ...r,
    names: r.names ? { ...r.names, ssid: null, bssid: null, networks: null } : null,
    wifi: r.wifi ? { ...r.wifi, ssid: null, bssid: null } : null,
    gatewayMac: null,
    publicIp: r.publicIp ? { ...r.publicIp, ip: null } : null,
    ipv6: r.ipv6 ? { works: r.ipv6.works, ip: null } : r.ipv6,
    vpn: r.vpn?.tailscale ? { ...r.vpn, tailscale: { ...r.vpn.tailscale, exitNodeName: null } } : r.vpn,
    captive: r.captive ? { ...r.captive, loginUrl: null } : null,
    // The salted key (not the address) survives, so a cached copy still matches its speed tests.
    cachedKey: r.cachedKey ?? networkKey(r),
  };
}
