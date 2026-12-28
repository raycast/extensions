// The history and the list of past alerts, as files.
import type { Alert } from "../alerts/watch";
import { KEEP_MS, type LogRow, formatRow, parseRows } from "../core/log";
import { appendLine, fileName, readText, remove, sizeOf, writeText } from "./files";

const logFile = (machine: string) => `history-${fileName(machine)}.csv`;
/** A week is about 500 KB. Trimming only now and then keeps every other write to one short line. */
const TRIM_BYTES = 800_000;

export function addToLog(machine: string, row: LogRow): void {
  const name = logFile(machine);
  appendLine(name, formatRow(row));
  if (sizeOf(name) < TRIM_BYTES) return;
  const kept = parseRows(readText(name), row.at - KEEP_MS);
  writeText(name, kept.map((r) => `${formatRow(r)}\n`).join(""));
}

export const readLog = (machine: string, since: number) => parseRows(readText(logFile(machine)), since);

export type PastAlert = Alert & { at: number; machine: string };
const ALERTS = "alerts.jsonl";
const KEEP_ALERTS = 200;

export function pastAlerts(machine: string, since: number): PastAlert[] {
  const out: PastAlert[] = [];
  for (const line of readText(ALERTS).split("\n")) {
    if (!line) continue;
    try {
      const a = JSON.parse(line) as PastAlert;
      if (a.machine === machine && a.at >= since) out.push(a);
    } catch {
      // A line that was cut short.
    }
  }
  return out.reverse();
}

export function addAlerts(list: PastAlert[]): void {
  if (!list.length) return;
  for (const a of list) appendLine(ALERTS, JSON.stringify(a));
  const lines = readText(ALERTS).split("\n").filter(Boolean);
  if (lines.length > KEEP_ALERTS * 1.5) writeText(ALERTS, `${lines.slice(-KEEP_ALERTS).join("\n")}\n`);
}

/** When a machine is removed from Statglass, its history goes too. */
export function forgetMachine(machine: string): void {
  remove(logFile(machine));
  remove(`latest-${fileName(machine)}.json`);
}
