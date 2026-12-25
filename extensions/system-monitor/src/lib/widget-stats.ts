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

export function roundToStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}
