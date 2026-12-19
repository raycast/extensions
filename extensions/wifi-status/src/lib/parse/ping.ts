import type { MtuReading, PingStats } from "../types";

/** Parses macOS `ping` output. Lost packets simply have no "time=" line. */
export function parsePing(output: string, target: string): PingStats {
  // One reply per sequence number: a duplicate reply (DUP!) doesn't count twice in the average and jitter.
  const seen = new Set<string>();
  const rtts: number[] = [];
  for (const m of output.matchAll(/icmp_seq=(\d+)[^\n]*?time=([\d.]+) ms/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    rtts.push(Number(m[2]));
  }
  const stats = output.match(/(\d+) packets transmitted, (\d+) (?:packets )?received/);
  // Without its summary line the run was cut off: the loss is unknown, never "0 %".
  if (!stats) throw new Error(`ping ${target} printed no summary`);
  const sent = Number(stats[1]);
  const received = Number(stats[2]);
  const lossPct = sent > 0 ? round1(((sent - Math.min(received, sent)) / sent) * 100) : 100;
  return {
    target,
    sent,
    received,
    lossPct,
    min: rtts.length ? round1(Math.min(...rtts)) : null,
    avg: rtts.length ? round1(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null,
    max: rtts.length ? round1(Math.max(...rtts)) : null,
    jitter: jitter(rtts),
    rtts,
  };
}

/** Mean absolute difference between consecutive round trips. */
export function jitter(rtts: number[]): number | null {
  if (rtts.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < rtts.length; i++) sum += Math.abs(rtts[i] - rtts[i - 1]);
  return round1(sum / (rtts.length - 1));
}

/** "frag needed and DF set (MTU 1452)" from a router on the way. */
export function parseFragNeeded(output: string): number | null {
  const m = output.match(/frag needed and DF set \(MTU (\d+)\)/);
  return m ? Number(m[1]) : null;
}

/** True when a don't-fragment ping got its answer back. */
export function pingSucceeded(output: string): boolean {
  return /\d+ packets transmitted, [1-9]\d* (?:packets )?received/.test(output);
}

/** macOS refuses locally: the packet is bigger than this Mac's own interface allows (e.g. a VPN tunnel). */
export function localTooBig(output: string): boolean {
  return /Message too long/i.test(output);
}

/**
 * Combines the don't-fragment pings. `small` is a 84-byte ping to the same target, `full` the 1472-byte
 * pings (tried twice), `smaller` the sizes tried after that. Outcomes:
 * - pass: 1500 bytes cross in one piece;
 * - reported: a router answered "fragmentation needed (MTU N)": normal on PPPoE, DSL and tunnels (information);
 * - local-limit: this Mac's own interface is smaller (VPN): information;
 * - black-hole: small and smaller packets pass, full-size ones vanish without any answer (orange);
 * - unknown: not even the small ping came back (pings blocked, offline): not measured.
 */
export function summarizeMtu(small: string, full: string[], smaller: Record<number, string>): MtuReading {
  const reported = [...full, ...Object.values(smaller)].map(parseFragNeeded).find((m) => m !== null) ?? null;
  let largest: number | null = null;
  for (const [size, output] of Object.entries(smaller))
    if (pingSucceeded(output)) largest = Math.max(largest ?? 0, Number(size) + 28);
  if (full.some(pingSucceeded)) return { passes: true, largest: 1500, reported: null, state: "pass" };
  if (!pingSucceeded(small))
    return { passes: false, largest: null, reported, state: reported ? "reported" : "unknown" };
  if (reported) return { passes: false, largest: largest ?? reported, reported, state: "reported" };
  if (full.some(localTooBig)) return { passes: false, largest, reported: null, state: "local-limit" };
  return { passes: false, largest, reported: null, state: largest ? "black-hole" : "unknown" };
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
