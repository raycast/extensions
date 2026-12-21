// The ports a machine listens on, and which process owns each. Pure.
import { type Reading, REASON, missing, ok } from "../core/snapshot";
import { splitExtra } from "../remote/extras.sh";

/** `all`: any machine that can reach this one. `local`: only programs on the machine itself. `address`: one network. */
export type PortScope = "all" | "local" | "address";

export type OpenPort = {
  proto: "tcp" | "udp";
  port: number;
  /** The address it listens on, such as "127.0.0.1", or "*" for every one. */
  address: string;
  scope: PortScope;
  pid?: number;
  name?: string;
  /** Owned by the system itself: a system user, or a program in the system's folders. */
  system?: boolean;
};

export type Ports = {
  list: OpenPort[];
  /** What is missing from the list, when something is: Linux shows other users' owners only to root, lsof only the user's own. */
  note?: string;
};

/** Shown after "Not shown". */
export const PORT_NOTE = {
  owners: "Other users' port owners",
  own: "Other users' ports",
};

const WIDEST: PortScope[] = ["all", "address", "local"];

export function scopeOf(address: string): PortScope {
  const a = address.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (a === "*" || a === "0.0.0.0" || a === "::" || a === "") return "all";
  if (/^127\./.test(a) || a === "::1" || a === "localhost" || /^::ffff:127\./i.test(a)) return "local";
  return "address";
}

/** "127.0.0.1.631", "*.5000", "::1.631" or "fe80::1%lo0.123": the port is after the last dot. */
function macAddress(text: string): { address: string; port: number } | undefined {
  const i = text.lastIndexOf(".");
  const port = Number(text.slice(i + 1));
  return i > 0 && Number.isInteger(port) ? { address: text.slice(0, i), port } : undefined;
}

/** "0.0.0.0:22", "[::]:22", "*:22" or "127.0.0.53%lo:53". */
function linuxAddress(text: string): { address: string; port: number } | undefined {
  const i = text.lastIndexOf(":");
  const port = Number(text.slice(i + 1));
  return i > 0 && Number.isInteger(port) ? { address: text.slice(0, i), port } : undefined;
}

/** macOS hands out ports from 49152 up to programs that only send. Linux starts at 32768. */
const isFixed = (port: number, mac: boolean) => port > 0 && port < (mac ? 49152 : 32768);

/**
 * `netstat -anv`: the owner is "name:pid" after the four numbers that follow the addresses, and its name can hold spaces.
 * TCP rows have a state column that UDP rows do not.
 */
function macRows(text: string, proto: "tcp" | "udp"): OpenPort[] {
  return text.split("\n").flatMap((line) => {
    const cols = line.trim().split(/\s+/);
    if (!cols[0]?.startsWith(proto)) return [];
    const local = macAddress(cols[3] ?? "");
    if (!local) return [];
    if (proto === "tcp" && cols[5] !== "LISTEN") return [];
    // A UDP socket with a far end, or on a port handed out for one reply, is not one that waits for others.
    if (proto === "udp" && (cols[4] !== "*.*" || !isFixed(local.port, true))) return [];
    const rest = line.slice(line.indexOf(cols[3]) + cols[3].length);
    const owner = /\s\d+\s+\d+\s+\d+\s+\d+\s+(.+?):(\d+)\s+[0-9a-f]{5}\s/.exec(rest);
    return [
      {
        proto,
        ...local,
        scope: scopeOf(local.address),
        ...(owner ? { name: owner[1].trim(), pid: Number(owner[2]) } : {}),
      },
    ];
  });
}

/** `ss -tulnp`, with the owner only when this user may see it. */
function ssRows(text: string): OpenPort[] {
  return text.split("\n").flatMap((line) => {
    const cols = line.trim().split(/\s+/);
    const proto = cols[0] === "tcp" || cols[0] === "udp" ? cols[0] : undefined;
    if (!proto || (proto === "tcp" && cols[1] !== "LISTEN")) return [];
    const local = linuxAddress(cols[4] ?? "");
    if (!local || (proto === "udp" && !isFixed(local.port, false))) return [];
    const owner = /users:\(\("((?:[^"\\]|\\.)*)",pid=(\d+)/.exec(line);
    return [
      { proto, ...local, scope: scopeOf(local.address), ...(owner ? { name: owner[1], pid: Number(owner[2]) } : {}) },
    ];
  });
}

/** BusyBox and old net-tools: "tcp 0 0 0.0.0.0:22 0.0.0.0:* LISTEN 123/sshd". */
function netstatRows(text: string): OpenPort[] {
  return text.split("\n").flatMap((line) => {
    const cols = line.trim().split(/\s+/);
    const proto = /^tcp6?$/.test(cols[0]) ? "tcp" : /^udp6?$/.test(cols[0]) ? "udp" : undefined;
    if (!proto || (proto === "tcp" && cols[5] !== "LISTEN")) return [];
    const local = linuxAddress(cols[3] ?? "");
    if (!local || (proto === "udp" && !isFixed(local.port, false))) return [];
    const owner = /\s(\d+)\/(\S.*)$/.exec(line);
    return [
      {
        proto,
        ...local,
        scope: scopeOf(local.address),
        ...(owner ? { name: owner[2].trim(), pid: Number(owner[1]) } : {}),
      },
    ];
  });
}

/** `lsof -FpcPn`: "p" starts a process, "c" names it, then "P" and "n" for each socket. */
function lsofRows(text: string): OpenPort[] {
  const rows: OpenPort[] = [];
  let pid: number | undefined;
  let name: string | undefined;
  let proto: "tcp" | "udp" | undefined;
  for (const line of text.split("\n")) {
    const kind = line[0];
    const value = line.slice(1);
    if (kind === "p") [pid, name] = [Number(value), undefined];
    else if (kind === "c") name = value;
    else if (kind === "P") proto = value === "TCP" ? "tcp" : value === "UDP" ? "udp" : undefined;
    else if (kind === "n" && proto && !value.includes("->")) {
      const local = linuxAddress(value);
      if (!local || (proto === "udp" && !isFixed(local.port, true))) continue;
      rows.push({ proto, ...local, scope: scopeOf(local.address), pid, name });
    }
  }
  return rows;
}

/** One row for each port and owner: IPv4 and IPv6 often listen side by side. The widest reach wins. */
function merge(rows: OpenPort[]): OpenPort[] {
  const byKey = new Map<string, OpenPort>();
  for (const r of rows) {
    const key = `${r.proto} ${r.port} ${r.pid ?? ""}`;
    const old = byKey.get(key);
    if (!old || WIDEST.indexOf(r.scope) < WIDEST.indexOf(old.scope))
      byKey.set(key, { ...r, name: r.name ?? old?.name });
  }
  return [...byKey.values()].sort(
    (a, b) => WIDEST.indexOf(a.scope) - WIDEST.indexOf(b.scope) || a.port - b.port || a.proto.localeCompare(b.proto),
  );
}

export function parsePorts(stdout: string): Reading<Ports> {
  const r = parseAll(stdout);
  if (!r.ok) return r;
  const out = splitExtra(stdout, "ports");
  const system = new Set((out?.sections.get("system") ?? "").split(/\s+/).filter(Boolean).map(Number));
  for (const p of r.value.list) if (p.pid !== undefined && system.has(p.pid)) p.system = true;
  return r;
}

function parseAll(stdout: string): Reading<Ports> {
  const out = splitExtra(stdout, "ports");
  if (!out?.complete) return missing(REASON.unreadable);
  if (out.system === "Darwin") {
    const lsof = out.sections.get("lsof");
    if (lsof !== undefined) return ok({ list: merge(lsofRows(lsof)), note: PORT_NOTE.own });
    const rows = [...macRows(out.sections.get("tcp") ?? "", "tcp"), ...macRows(out.sections.get("udp") ?? "", "udp")];
    return ok({ list: merge(rows) });
  }
  const ss = out.sections.get("ss");
  const netstat = out.sections.get("netstat");
  if (ss === undefined && netstat === undefined) return missing(REASON.notReported);
  const rows = ss !== undefined ? ssRows(ss) : netstatRows(netstat ?? "");
  const hidden = out.sections.get("uid") !== "0" && ss !== undefined;
  return ok({ list: merge(rows), ...(hidden ? { note: PORT_NOTE.owners } : {}) });
}

/** A port's owners grouped, so "node" with five ports is one row: owner, protocol and ports in order. */
export type PortOwner = { name?: string; pid?: number; scope: PortScope; ports: OpenPort[] };

export function portOwners(list: OpenPort[], scopes: PortScope[]): PortOwner[] {
  const owners = new Map<string, PortOwner>();
  for (const p of list) {
    if (!scopes.includes(p.scope)) continue;
    const key = p.pid === undefined ? `? ${p.port} ${p.proto}` : String(p.pid);
    const o = owners.get(key) ?? { name: p.name, pid: p.pid, scope: p.scope, ports: [] };
    o.ports.push(p);
    owners.set(key, o);
  }
  return [...owners.values()].sort((a, b) => a.ports[0].port - b.ports[0].port);
}

/** "TCP 3000, 5173 · UDP 5353". */
export function portsText(ports: OpenPort[]): string {
  const of = (proto: "tcp" | "udp") =>
    [...new Set(ports.filter((p) => p.proto === proto).map((p) => p.port))].sort((a, b) => a - b);
  return (["tcp", "udp"] as const)
    .map((proto) => (of(proto).length ? `${proto.toUpperCase()} ${of(proto).join(", ")}` : ""))
    .filter(Boolean)
    .join("   ");
}
