export type CpuTimes = { idle: number; user: number; sys: number; total: number };

type CoreTimes = { times: Record<string, number> & { idle: number; user: number; sys: number } };

export function sumCpuTimes(cores: CoreTimes[]): CpuTimes {
  return cores.reduce(
    (sum, { times }) => ({
      idle: sum.idle + times.idle,
      user: sum.user + times.user,
      sys: sum.sys + times.sys,
      total: sum.total + Object.values(times).reduce((a, b) => a + b, 0),
    }),
    { idle: 0, user: 0, sys: 0, total: 0 },
  );
}

export function cpuTimeShare(previous: CpuTimes, current: CpuTimes, kind: "idle" | "user" | "sys"): number {
  const total = current.total - previous.total;
  if (total <= 0) return kind === "idle" ? 1 : 0;
  return (current[kind] - previous[kind]) / total;
}

export function cpuUsage(previous: CpuTimes, current: CpuTimes): number {
  return 1 - cpuTimeShare(previous, current, "idle");
}

function pageCount(vmStat: string, label: string): number {
  const match = vmStat.match(new RegExp(`${label}:\\s+(\\d+)`));
  if (!match) throw new Error(`vm_stat output is missing "${label}"`);
  return Number(match[1]);
}

function pageSize(vmStat: string): number {
  return Number(vmStat.match(/page size of (\d+) bytes/)?.[1] ?? 4096);
}

export function usedMemoryBytes(vmStat: string): number {
  const appMemory = pageCount(vmStat, "Anonymous pages") - pageCount(vmStat, "Pages purgeable");
  const wired = pageCount(vmStat, "Pages wired down");
  const compressed = pageCount(vmStat, "Pages occupied by compressor");
  return (appMemory + wired + compressed) * pageSize(vmStat);
}

export function compressedMemoryBytes(vmStat: string): number {
  return pageCount(vmStat, "Pages occupied by compressor") * pageSize(vmStat);
}

export type PressureLevel = "normal" | "warning" | "critical";
export type MemoryPressure = { level: PressureLevel; swapUsedBytes: number };

const PRESSURE_LEVELS: Record<string, PressureLevel> = { "1": "normal", "2": "warning", "4": "critical" };

export function parseMemoryPressure(sysctlOutput: string): MemoryPressure {
  const [levelLine = "", swapLine = ""] = sysctlOutput.trim().split("\n");
  const level = PRESSURE_LEVELS[levelLine.trim()];
  const swapUsedMegabytes = swapLine.match(/used = ([\d.]+)M/)?.[1];
  if (!level || swapUsedMegabytes === undefined) throw new Error(`Unexpected sysctl output: ${sysctlOutput}`);
  return { level, swapUsedBytes: Number(swapUsedMegabytes) * 1024 ** 2 };
}

export type Battery = { fraction: number; status: string; timeRemaining?: string; onAcPower: boolean };

export function parseBattery(pmsetOutput: string): Battery | undefined {
  const match = pmsetOutput.match(/InternalBattery.*?(\d+)%; ([^;]+);(?: (\d+:\d+) remaining)?/);
  if (!match) return undefined;
  const [, percent, status, timeRemaining] = match;
  return {
    fraction: Number(percent) / 100,
    status,
    timeRemaining: timeRemaining === "0:00" ? undefined : timeRemaining,
    onAcPower: pmsetOutput.includes("'AC Power'"),
  };
}

export function isCharging({ status }: Battery): boolean {
  return status === "charging" || status === "finishing charge";
}

export function formatGigabytes(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(1);
}

export function roundToStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}
