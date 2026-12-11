import type { TailscaleInfo } from "../types";

interface Peer {
  HostName?: string;
  DNSName?: string;
  ExitNode?: boolean;
  Active?: boolean;
  Relay?: string;
  CurAddr?: string;
  PeerRelay?: string;
}

interface Status {
  BackendState?: string;
  Peer?: Record<string, Peer>;
  ExitNodeStatus?: { ID?: string; Online?: boolean } | null;
}

/**
 * Parses `tailscale status --json`. A peer is direct when it has a current address (CurAddr), relayed
 * through DERP when it has none. With an exit node, that node's path is what matters for speed.
 */
export function parseTailscaleStatus(json: string): TailscaleInfo {
  const status = JSON.parse(json) as Status;
  const peers = Object.values(status.Peer ?? {});
  const exit = peers.find((p) => p.ExitNode);
  const relevant = exit ? [exit] : peers.filter((p) => p.Active);
  const relayed = relevant.length ? relevant.some((p) => !p.CurAddr && !p.PeerRelay) : null;
  return {
    running: status.BackendState === "Running",
    exitNode: Boolean(exit || status.ExitNodeStatus?.ID),
    exitNodeName: exit ? (exit.HostName ?? exit.DNSName?.split(".")[0] ?? null) : null,
    relayed,
  };
}

/**
 * This Mac's Tailscale addresses from `tailscale status --json` (top-level `TailscaleIPs`, else `Self`'s),
 * only while Tailscale runs. Null when it doesn't run or the output isn't its JSON.
 */
export function parseTailscaleIps(json: string): { ipv4: string | null; ipv6: string | null } | null {
  let status: { BackendState?: string; TailscaleIPs?: unknown; Self?: { TailscaleIPs?: unknown } | null };
  try {
    status = JSON.parse(json);
  } catch {
    return null;
  }
  if (!status || status.BackendState !== "Running") return null;
  const list = [status.TailscaleIPs, status.Self?.TailscaleIPs].find(Array.isArray) as unknown[] | undefined;
  const ips = (list ?? []).filter((x): x is string => typeof x === "string");
  const ipv4 = ips.find((ip) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) ?? null;
  const ipv6 = ips.find((ip) => ip.includes(":") && /^[0-9a-f:]+$/i.test(ip)) ?? null;
  return ipv4 || ipv6 ? { ipv4, ipv6 } : null;
}
