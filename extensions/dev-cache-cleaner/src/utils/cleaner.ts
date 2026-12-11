import { execFile } from "child_process";
import { promisify } from "util";
import { existsSync } from "fs";
import type { ScanResult } from "../types";
import { measureSize } from "./disk";

const execFileAsync = promisify(execFile);

/**
 * Clean a scan result using the appropriate method:
 * - "rmrf": rm -rf the path
 * - "command": run the tool-specific command
 * Returns the size that was freed (estimated).
 */
export async function cleanResult(result: ScanResult): Promise<number> {
  const freed = result.size;

  try {
    if (result.cleanAction.type === "rmrf") {
      if (!existsSync(result.path)) return 0;
      // `--` end-of-options marker prevents paths starting with `-` from being
      // treated as options (defense in depth, even though our paths are controlled).
      // We delete the directory itself rather than trashing it: cache directories
      // can be many GB and trashing them defeats the purpose (no immediate space freed).
      await execFileAsync("rm", ["-rf", "--", result.path], { timeout: 60000 });
    } else {
      await execFileAsync(result.cleanAction.command, result.cleanAction.args, { timeout: 120000 });
    }
    return freed;
  } catch {
    return 0;
  }
}

/**
 * Whether Clean Safe Caches removes this result: safe, its tool installed, and something to free.
 */
export function isSafeToClean(result: ScanResult): boolean {
  return result.risk === "safe" && result.available && result.size > 0;
}

/**
 * Clean all safe results. Returns the bytes freed and the results it cleaned; one whose clean
 * failed is not among them.
 */
export async function cleanAllSafe(results: ScanResult[]): Promise<{ freed: number; cleaned: ScanResult[] }> {
  let freed = 0;
  const cleaned: ScanResult[] = [];
  for (const result of results.filter(isSafeToClean)) {
    const bytes = await cleanResult(result);
    if (bytes > 0) {
      freed += bytes;
      cleaned.push(result);
    }
  }
  return { freed, cleaned };
}

/**
 * What each cleaned result left, by path: null once its path is gone, else the result with its
 * size measured again, since a tool's clean (`pnpm store prune`, `gem cleanup`) can keep part of
 * a cache, or all of it. One `du` could not measure keeps the size it had: a failed measurement is
 * not an empty cache.
 */
export async function measureLeft(cleaned: ScanResult[]): Promise<Map<string, ScanResult | null>> {
  const left = await Promise.all(
    cleaned.map(async (r) => {
      if (!existsSync(r.path)) return null;
      const size = await measureSize(r.path);
      return size === undefined ? r : { ...r, size };
    }),
  );
  return new Map(cleaned.map((r, i) => [r.path, left[i]]));
}

/**
 * A stored scan after a clean: each cleaned path replaced by what it left, or dropped once gone.
 * Matched by path, which the cleaner acts on and which every safe result has its own.
 */
export function afterClean(results: ScanResult[], left: Map<string, ScanResult | null>): ScanResult[] {
  return results.flatMap((r) => {
    if (!left.has(r.path)) return [r];
    const now = left.get(r.path);
    return now ? [now] : [];
  });
}
