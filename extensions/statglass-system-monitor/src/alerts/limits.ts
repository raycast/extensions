// When a reading counts as high or critical. The user picks "high"; "critical" follows from it. Pure.
import type { Thresholds } from "../charts/theme";

export type Limits = {
  cpu: Thresholds;
  /** Left out: each Mac's own memory pressure decides, and the share in use does on Linux. */
  memory?: Thresholds;
  disk: Thresholds;
  temperature: Thresholds;
};

/** For machines that do not report memory pressure. */
export const MEMORY_SHARE: Thresholds = { high: 90, critical: 96 };

/** `part` of the way from "high" to 100%. */
const toward100 = (high: number, part: number): Thresholds => ({ high, critical: high + (100 - high) * part });

export type LimitChoice = { cpuHigh?: string; memoryHigh?: string; diskHigh?: string; temperatureHigh?: string };

export function limitsFrom(c: LimitChoice = {}): Limits {
  const pick = (text: string | undefined, otherwise: number) => {
    const n = Number(text);
    return n > 0 && n < 130 ? n : otherwise;
  };
  const memory = pick(c.memoryHigh, 0);
  const temperature = pick(c.temperatureHigh, 95);
  return {
    cpu: toward100(pick(c.cpuHigh, 85), 0.8),
    memory: memory ? toward100(memory, 0.6) : undefined,
    disk: toward100(pick(c.diskHigh, 90), 0.5),
    temperature: { high: temperature, critical: temperature + 10 },
  };
}

export const DEFAULT_LIMITS = limitsFrom();
