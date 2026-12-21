// A remote machine, and the arguments that reach it. Pure.
import type { SshHost } from "./ssh-config";
import type { TailscalePeer } from "./tailscale";

export type Target = { id: string; name: string; host: string; user?: string; port?: number };

const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,252}$/;
const IPV6 = /^[0-9A-Fa-f:.]*:[0-9A-Fa-f:.]*(%[A-Za-z0-9]+)?$/;
const USER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/;

/** ssh wants IPv6 without the brackets people paste from a URL. */
const bareHost = (host: string) => /^\[(.+)\]$/.exec(host)?.[1] ?? host;

/** A plain message for the form, or undefined when the machine can be used. Only known-safe characters are allowed. */
export function validateTarget(t: Target): string | undefined {
  const host = bareHost(t.host);
  if (!host) return "Enter a host or IP";
  if (host.includes("@")) return "Use the Username field";
  if (!NAME.test(host) && !IPV6.test(host)) return "No spaces or symbols";
  if (t.user !== undefined && !USER.test(t.user)) return "Invalid characters";
  if (t.port !== undefined && !(Number.isInteger(t.port) && t.port >= 1 && t.port <= 65535)) return "Use 1 to 65535";
  return undefined;
}

/** Arguments for /usr/bin/ssh, spawned without a shell. Host keys are always checked; nothing here may turn that off. */
export function sshArgs(t: Target, remoteCommand: string[]): string[] {
  const problem = validateTarget(t);
  if (problem) throw new Error(problem);
  return [
    "-T",
    ...["BatchMode=yes", "ConnectTimeout=8", "ServerAliveInterval=5", "ServerAliveCountMax=2"].flatMap((o) => [
      "-o",
      o,
    ]),
    ...(t.user ? ["-l", t.user] : []),
    ...(t.port ? ["-p", String(t.port)] : []),
    "--",
    bareHost(t.host),
    ...remoteCommand,
  ];
}

/** Machines to suggest. One found both ways appears once, as its SSH alias, which carries the user's own settings. */
export function mergeDiscovered(ssh: SshHost[], peers: TailscalePeer[]): Target[] {
  const known = new Set(ssh.flatMap((h) => [h.alias, h.hostName ?? ""]).map((n) => n.toLowerCase()));
  return [
    // No user or port: ssh reads them from the config, including Match rules we do not follow.
    ...ssh.map((h): Target => ({ id: `ssh:${h.alias}`, name: h.alias, host: h.alias })),
    ...peers
      .filter((p) => ![p.name, p.dnsName, p.ip].some((n) => n && known.has(n.toLowerCase())))
      .map((p): Target => ({
        id: `tailscale:${p.dnsName ?? p.name}`,
        name: p.name,
        host: p.dnsName ?? p.ip ?? p.name,
      })),
  ].filter((t) => !validateTarget(t));
}

/** Opens the user's own terminal app on this machine, for trusting its host key or signing in by hand. */
export function sshUrl(t: Target): string {
  const problem = validateTarget(t);
  if (problem) throw new Error(problem);
  const host = bareHost(t.host);
  return `ssh://${t.user ? `${t.user}@` : ""}${host.includes(":") ? `[${host}]` : host}${t.port ? `:${t.port}` : ""}`;
}

/** "me@box:2222", or just the host when ssh decides the rest. */
export function addressText(t: Target): string {
  return `${t.user ? `${t.user}@` : ""}${t.host}${t.port ? `:${t.port}` : ""}`;
}

/** Reads the saved list. Anything that no longer passes the checks is dropped, so it can never reach ssh. */
export function parseMachines(json: string | undefined): Target[] {
  let data: unknown;
  try {
    data = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  return data.flatMap((raw): Target[] => {
    if (!raw || typeof raw !== "object") return [];
    const { id, name, host, user, port } = raw as Record<string, unknown>;
    if (typeof id !== "string" || !id || seen.has(id) || typeof host !== "string") return [];
    const t: Target = {
      id,
      name: typeof name === "string" && name.trim() ? name.trim() : host,
      host,
      ...(typeof user === "string" && user && { user }),
      ...(typeof port === "number" && { port }),
    };
    if (validateTarget(t)) return [];
    seen.add(id);
    return [t];
  });
}
