// Delay and loss to a few places, from /sbin/ping. Pure.
import type { Point } from "./history";

/** Short runs that are started again: Tinycast never stops a process when a command closes. */
export const PING_COUNT = 20;
const TIMEOUT_MS = 1000;
/** What the figures cover. The chart shows its last minute. */
export const PING_WINDOW_MS = 120_000;

/** A name or IPv4 address that can go on a command line. IPv6 needs another program. */
export const canPing = (host: string) => /^[A-Za-z0-9_][A-Za-z0-9._-]{0,252}$/.test(host);

export const pingArgs = (host: string, everyS: number) => [
  "-n",
  ...["-c", String(PING_COUNT), "-i", String(everyS), "-W", String(TIMEOUT_MS)],
  host,
];

/** Milliseconds, "lost", or nothing for a line that is neither. */
export function parsePing(line: string): number | "lost" | undefined {
  const time = /^\d+ bytes from .* time=([\d.]+) ms/.exec(line);
  if (time) return line.includes("(DUP!)") ? undefined : Number(time[1]);
  return /^Request timeout for icmp_seq/.test(line) ? "lost" : undefined;
}

export type PingTrack = {
  id: string;
  name: string;
  /** What is asked, as shown. */
  host?: string;
  /** `value` is left out for a ping without an answer. */
  points: { at: number; value?: number }[];
  /** Why nothing is measured. */
  note?: string;
};
/** Keys of the two tracks that are always there. Machines use their own IDs. */
export const ROUTER = "router";
export const INTERNET = "internet";

export function addPing(t: PingTrack, at: number, value: number | "lost"): void {
  t.points = [...t.points.filter((p) => p.at > at - PING_WINDOW_MS), value === "lost" ? { at } : { at, value }];
}

export type PingStats = {
  /** The middle value, so that one slow answer does not move it. Missing when nothing answered. */
  ms?: number;
  slowest?: number;
  /** How far one answer is from the next, on average. */
  jitter?: number;
  /** Percent. */
  loss: number;
  count: number;
};

export function pingStats(t: PingTrack | undefined): PingStats | undefined {
  if (!t?.points.length) return undefined;
  const all = t.points.flatMap((p) => p.value ?? []);
  const sorted = [...all].sort((a, b) => a - b);
  const steps = all.slice(1).map((v, i) => Math.abs(v - all[i]));
  return {
    ms: sorted[Math.floor(sorted.length / 2)],
    slowest: sorted[sorted.length - 1],
    jitter: steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : undefined,
    loss: ((t.points.length - all.length) / t.points.length) * 100,
    count: t.points.length,
  };
}

/** One lost answer is ordinary. This many of at least this number is not. */
const ENOUGH = 10;
const LOSING = 5;
export type PingState = "fine" | "losing" | "silent";
export function pingState(s: PingStats | undefined): PingState {
  if (!s) return "fine";
  if (s.ms === undefined) return s.count >= 3 ? "silent" : "fine";
  return s.count >= ENOUGH && s.loss >= LOSING && s.loss * s.count >= 200 ? "losing" : "fine";
}

/** Stretches of answers, broken where one was lost, so a chart never draws a line over a gap. */
export function answered(t: PingTrack | undefined): Point[][] {
  const runs: Point[][] = [[]];
  for (const p of t?.points ?? [])
    if (p.value === undefined) runs.push([]);
    else runs[runs.length - 1].push({ at: p.at, value: p.value });
  return runs.filter((r) => r.length > 1);
}

/** The address of the router and the way out, from `route -n get default`. */
export function parseRoute(text: string): { gateway?: string; iface?: string } {
  const field = (name: string) => new RegExp(`^ *${name}: (\\S+)$`, "m").exec(text)?.[1];
  const gateway = field("gateway");
  return { gateway: gateway && /^[\d.]+$/.test(gateway) ? gateway : undefined, iface: field("interface") };
}

/** Where a machine really is, from `ssh -G`, which reads the settings without connecting. */
export function parseSshRoute(text: string): { host?: string; via: boolean } {
  const field = (name: string) => new RegExp(`^${name} (.+)$`, "m").exec(text)?.[1];
  const via = [field("proxyjump"), field("proxycommand")].some((v) => v && v !== "none");
  return { host: field("hostname"), via };
}
