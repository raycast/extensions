import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import os from "node:os";
import { promisify } from "node:util";

const run = promisify(execFile);

export type Battery = {
  level: number; // 0...1
  status: string; // "charging", "discharging", "charged", "AC attached", ...
  remaining?: string; // "h:mm"
};

export type Stats = {
  cpu: number; // 0...1
  cores: number;
  memoryUsed: number;
  memoryTotal: number;
  diskUsed: number;
  diskTotal: number;
  battery?: Battery;
  gpu?: number; // 0...1, undefined when the GPU doesn't report utilization
  networkIn: number; // bytes per second
  networkOut: number;
};

type Ticks = { busy: number; total: number };

function cpuTicks(): Ticks {
  return os.cpus().reduce(
    (sum, { times }) => {
      const busy = times.user + times.nice + times.sys + times.irq;
      return { busy: sum.busy + busy, total: sum.total + busy + times.idle };
    },
    { busy: 0, total: 0 },
  );
}

let previousTicks: Ticks | undefined;

/** Busy share of CPU time since the last call; the first call measures over `firstSampleMs`. */
async function cpuUsage(firstSampleMs = 500): Promise<number> {
  if (!previousTicks) {
    previousTicks = cpuTicks();
    await new Promise((resolve) => setTimeout(resolve, firstSampleMs));
  }
  const current = cpuTicks();
  const busy = current.busy - previousTicks.busy;
  const total = current.total - previousTicks.total;
  previousTicks = current;
  return total > 0 ? busy / total : 0;
}

/** "Memory Used" as Activity Monitor reports it: app memory + wired + compressed. */
async function memory(): Promise<{ used: number; total: number }> {
  const total = os.totalmem();
  const { stdout } = await run("/usr/bin/vm_stat");
  const pageSize = Number(stdout.match(/page size of (\d+) bytes/)?.[1] ?? 16384);
  const pages = (label: string) => Number(stdout.match(new RegExp(`${label}:\\s+(\\d+)`))?.[1] ?? 0);

  const app = pages("Anonymous pages") - pages("Pages purgeable");
  const used = (Math.max(app, 0) + pages("Pages wired down") + pages("Pages occupied by compressor")) * pageSize;
  return { used: Math.min(used, total), total };
}

async function disk(): Promise<{ used: number; total: number }> {
  const { blocks, bavail, bsize } = await statfs("/");
  const total = blocks * bsize;
  return { used: total - bavail * bsize, total };
}

/** GPU busy share from the accelerator's performance statistics, as Activity Monitor's GPU History uses. */
async function gpu(): Promise<number | undefined> {
  const { stdout } = await run("/usr/sbin/ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"]);
  const values = [...stdout.matchAll(/"(?:Device Utilization %|GPU Activity\(%\))"=(\d+)/g)].map((m) => Number(m[1]));
  return values.length ? Math.min(Math.max(...values) / 100, 1) : undefined;
}

type NetCounters = { received: number; sent: number; time: number };

/** Bytes received and sent on Ethernet and Wi-Fi (en*) interfaces since boot. */
async function netCounters(): Promise<NetCounters> {
  const { stdout } = await run("/usr/sbin/netstat", ["-ibn"]);
  let received = 0;
  let sent = 0;
  for (const line of stdout.split("\n")) {
    const cols = line.trim().split(/\s+/);
    // Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll — one <Link#n> row per interface.
    if (cols[0]?.startsWith("en") && cols[2]?.startsWith("<Link#") && cols.length >= 11) {
      received += Number(cols[cols.length - 5]);
      sent += Number(cols[cols.length - 2]);
    }
  }
  return { received, sent, time: Date.now() };
}

let previousNet: NetCounters | undefined;

/** Download and upload rates since the last call; the first call measures over `firstSampleMs`. */
async function network(firstSampleMs = 500): Promise<{ in: number; out: number }> {
  if (!previousNet) {
    previousNet = await netCounters();
    await new Promise((resolve) => setTimeout(resolve, firstSampleMs));
  }
  const current = await netCounters();
  const seconds = (current.time - previousNet.time) / 1000;
  const rate = (now: number, before: number) => (seconds > 0 && now >= before ? (now - before) / seconds : 0);
  const result = { in: rate(current.received, previousNet.received), out: rate(current.sent, previousNet.sent) };
  previousNet = current;
  return result;
}

/** Undefined on Macs without an internal battery. */
async function battery(): Promise<Battery | undefined> {
  const { stdout } = await run("/usr/bin/pmset", ["-g", "batt"]);
  const line = stdout.split("\n").find((l) => l.includes("InternalBattery"));
  const match = line?.match(/(\d+)%;\s*([^;]+);\s*(\d+:\d+)?/);
  if (!match) return undefined;

  const remaining = match[3] && match[3] !== "0:00" ? match[3] : undefined;
  return { level: Number(match[1]) / 100, status: match[2].trim(), remaining };
}

export async function getStats(): Promise<Stats> {
  const [cpu, mem, dsk, batt, gpuUse, net] = await Promise.all([
    cpuUsage(),
    memory(),
    disk(),
    battery().catch(() => undefined),
    gpu().catch(() => undefined),
    network(),
  ]);
  return {
    cpu,
    cores: os.cpus().length,
    memoryUsed: mem.used,
    memoryTotal: mem.total,
    diskUsed: dsk.used,
    diskTotal: dsk.total,
    battery: batt,
    gpu: gpuUse,
    networkIn: net.in,
    networkOut: net.out,
  };
}

export function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

export function bytes(value: number, base = 1000): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (value >= base && unit < units.length - 1) {
    value /= base;
    unit++;
  }
  return `${value.toFixed(unit >= 3 ? 1 : 0)} ${units[unit]}`;
}

/** Network rate, e.g. "21 kB/s". */
export function rate(bytesPerSecond: number): string {
  const units = ["B/s", "kB/s", "MB/s", "GB/s"];
  let value = Math.max(bytesPerSecond, 0);
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function batteryDetail(b: Battery): string {
  const status = b.status.charAt(0).toUpperCase() + b.status.slice(1);
  if (!b.remaining) return status;
  return `${status} · ${b.remaining} ${b.status === "charging" ? "to full" : "left"}`;
}
