// Which apps are using the network, from `nettop`. Pure.
import type { Process } from "../core/snapshot";

export const NETTOP_SECONDS = 2;
/** Two rounds: the first holds totals so far, the second what moved since. Its output only arrives once it exits. */
export const NETTOP_ARGS = ["-P", "-d", "-x", "-L", "2", "-s", String(NETTOP_SECONDS), "-J", "bytes_in,bytes_out"];

/** Bytes per second. */
export type AppTraffic = { pid: number; name: string; rx: number; tx: number };

/** `nettop` cuts names to 15 characters, so full ones come from the process list when it has them. */
export function parseNettop(text: string, processes: Process[] = []): AppTraffic[] {
  const last = text.split(/^.*,bytes_in,bytes_out,.*$/m);
  if (last.length < 3) return [];
  const names = new Map(processes.map((p) => [p.pid, p.name]));
  return last[last.length - 1]
    .split("\n")
    .flatMap((line): AppTraffic[] => {
      const m = /^(.+)\.(\d+),(\d+),(\d+),?$/.exec(line.trim());
      if (!m) return [];
      const pid = Number(m[2]);
      const [rx, tx] = [Number(m[3]) / NETTOP_SECONDS, Number(m[4]) / NETTOP_SECONDS];
      return rx + tx > 0 ? [{ pid, name: names.get(pid) ?? m[1], rx, tx }] : [];
    })
    .sort((a, b) => b.rx + b.tx - a.rx - a.tx);
}
