import { execFile } from "node:child_process";
import { homedir } from "node:os";

export function expandHome(p: string | undefined, fallback: string): string {
  const value = p?.trim() || fallback;
  return value.startsWith("~") ? homedir() + value.slice(1) : value;
}

export function run(file: string, args: string[], timeoutMs = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      // lsof exits 1 when nothing matches; its stdout is still valid.
      if (error && !stdout) reject(error);
      else resolve(stdout);
    });
  });
}

export function compact(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
