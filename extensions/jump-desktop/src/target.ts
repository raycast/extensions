import { isIPv6 } from "net";

export type Protocol = "rdp" | "vnc";

export interface Target {
  host: string;
  port?: string;
  username?: string;
  protocol?: Protocol;
}

export const DEFAULT_PORTS: Record<Protocol, number> = { rdp: 3389, vnc: 5900 };

export function isValidPort(port: string): boolean {
  return /^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535;
}

/** A bare host name, IPv4 address or IPv6 address, without user, port or path. */
export function isValidHost(host: string): boolean {
  if (host.includes(":")) return isIPv6(host);
  return /^[\p{L}\p{N}_]([\p{L}\p{N}._-]*[\p{L}\p{N}_.])?$/u.test(host);
}

/**
 * Parses `[rdp://|vnc://][user@]host[:port]`. An IPv6 host needs brackets if a port follows it.
 * Rejects `user:password@host`: Jump warns against passwords in links, which can be logged.
 */
export function parseTarget(text: string): Target | undefined {
  const match = /^(?:(rdp|vnc):\/\/)?(?:(.+)@)?([^@]+?)\/?$/i.exec(text.trim());
  if (!match) return undefined;
  const [, scheme, username, address] = match;
  if (username?.includes(":")) return undefined;

  let host = address;
  let port: string | undefined;
  const bracketed = /^\[([^\]]+)\](?::(.*))?$/.exec(address);
  if (bracketed) {
    [, host, port] = bracketed;
    if (!host.includes(":")) return undefined;
  } else if (address.split(":").length === 2) {
    [host, port] = address.split(":");
  }

  if (!isValidHost(host) || (port !== undefined && !isValidPort(port))) return undefined;
  return { host, port, username, protocol: scheme?.toLowerCase() as Protocol | undefined };
}

/** Builds a launch link: https://docs.jumpdesktop.com/viewer/launch-links/ */
export function jumpUrl({ host, port, username, protocol = "rdp" }: Target): string {
  const params = [
    // Jump also accepts host:port here, so an IPv6 address is bracketed to keep it unambiguous.
    ["host", host.includes(":") ? `[${host}]` : host],
    ["protocol", protocol],
    ["port", port],
    ["username", username],
  ];
  return `jump://?${params
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value as string)}`)
    .join("&")}`;
}
