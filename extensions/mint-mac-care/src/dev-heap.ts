import { environment } from "@raycast/api";
import { statSync } from "node:fs";

/**
 * In `ray develop` only, one line in its log: the JS heap at a step of Free Disk's looks (round 11, VM walk 5 F2:
 * "Command Out of Memory" at Raycast's 100 MB heap on ↵ Scan Optimizable, a failure no test here reproduced). The VM
 * walk reads these lines next to Raycast's own. A step logged often (`render`) is logged at most once a second.
 * Nothing is logged in a Store build, and nothing is kept.
 */
const lastLogged = new Map<string, number>();

type Field = number | string | boolean | undefined;

export function devHeap(step: string, fields: Record<string, Field | (() => Field)> = {}, every = 0): void {
  if (!environment.isDevelopment) return;
  const now = Date.now();
  if (every > 0 && now - (lastLogged.get(step) ?? 0) < every) return;
  lastLogged.set(step, now);
  const { heapUsed, external } = process.memoryUsage();
  const words = Object.entries(fields)
    .map(([name, value]) => [name, typeof value === "function" ? value() : value] as const)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${value}`);
  console.log(
    [
      `[mint-heap] ${step}`,
      `heapMB=${(heapUsed / 2 ** 20).toFixed(1)}`,
      `externalMB=${(external / 2 ** 20).toFixed(1)}`,
    ]
      .concat(words)
      .join(" "),
  );
}

/** A file's size in bytes, or nothing when it is not there: for a `devHeap` field, read only in `ray develop`. */
export function fileBytes(file: string): number | undefined {
  try {
    return statSync(file).size;
  } catch {
    return undefined;
  }
}
