import { execFile } from "node:child_process";
import { cpus, totalmem } from "node:os";
import { promisify } from "node:util";

const run = promisify(execFile);

export type CpuTimes = { idle: number; total: number };

export function sampleCpu(): CpuTimes {
  let idle = 0;
  let total = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

/** Busy fraction (0..1) between two samples. */
export function cpuUsage(prev: CpuTimes, next: CpuTimes): number {
  const total = next.total - prev.total;
  return total <= 0 ? 0 : 1 - (next.idle - prev.idle) / total;
}

export type Memory = {
  usedBytes: number;
  totalBytes: number;
  fraction: number;
};

/** Activity Monitor's "Memory Used": app memory + wired + compressed. */
export async function readMemory(): Promise<Memory> {
  const { stdout } = await run("/usr/bin/vm_stat");
  const pageSize = Number(
    /page size of (\d+) bytes/.exec(stdout)?.[1] ?? 16384,
  );
  const pages = (label: string) =>
    Number(new RegExp(`${label}:\\s+(\\d+)`).exec(stdout)?.[1] ?? 0);

  const used =
    (pages("Anonymous pages") -
      pages("Pages purgeable") +
      pages("Pages wired down") +
      pages("Pages occupied by compressor")) *
    pageSize;
  const totalBytes = totalmem();
  return {
    usedBytes: used,
    totalBytes,
    fraction: Math.min(1, used / totalBytes),
  };
}

export const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);
