import type { ConnectionsReading } from "../types";

export interface TcpConnection {
  local: string;
  remote: string;
  remoteIp: string;
  state: string;
}

const HALF_CLOSED = new Set(["TIME_WAIT", "CLOSE_WAIT", "FIN_WAIT_1", "FIN_WAIT_2", "LAST_ACK", "CLOSING"]);

/** Parses `netstat -an -p tcp`. Addresses are "a.b.c.d.port" or "ipv6.port". */
export function parseNetstat(output: string): TcpConnection[] {
  const rows: TcpConnection[] = [];
  for (const line of output.split("\n")) {
    const cols = line.trim().split(/\s+/);
    if (!/^tcp[46]*$/.test(cols[0] ?? "") || cols.length < 6) continue;
    const [, , , local, remote, state] = cols;
    rows.push({ local, remote, remoteIp: stripPort(remote), state });
  }
  return rows;
}

function stripPort(address: string): string {
  const i = address.lastIndexOf(".");
  return i > 0 ? address.slice(0, i) : address;
}

/** Connections inside the Mac (loopback) or on the link itself (link-local) never reach the router. */
export function isLocalOnly(ip: string): boolean {
  const a = ip.replace(/^::ffff:/i, "").toLowerCase();
  return /^127\./.test(a) || a === "::1" || /^fe[89ab]/.test(a) || /^169\.254\./.test(a) || a === "*";
}

/**
 * Connections to the local network (printers, NAS, the router itself) or into a VPN/Tailscale range don't take a
 * slot in the router's internet connection (NAT) table: 10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7.
 */
export function staysInside(ip: string): boolean {
  const a = ip.replace(/^::ffff:/i, "").toLowerCase();
  return (
    /^10\./.test(a) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(a) ||
    /^192\.168\./.test(a) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a) ||
    /^f[cd][0-9a-f]{2}:/.test(a)
  );
}

export function summarizeConnections(rows: TcpConnection[]): Omit<ConnectionsReading, "topApps"> {
  const byState: Record<string, number> = {};
  let total = 0;
  let halfClosed = 0;
  for (const row of rows) {
    if (row.state === "LISTEN" || isLocalOnly(row.remoteIp) || staysInside(row.remoteIp)) continue;
    total++;
    byState[row.state] = (byState[row.state] ?? 0) + 1;
    if (HALF_CLOSED.has(row.state)) halfClosed++;
  }
  return { total, halfClosed, established: byState.ESTABLISHED ?? 0, byState };
}

/** Connections whose remote address is one of `ips` (any state except LISTEN). */
export function countConnectionsTo(rows: TcpConnection[], ips: string[]): number {
  const wanted = new Set(ips.map(normalizeIp));
  return rows.filter((r) => r.state !== "LISTEN" && wanted.has(normalizeIp(r.remoteIp))).length;
}

function normalizeIp(ip: string): string {
  return ip.replace(/^::ffff:/, "").toLowerCase();
}
