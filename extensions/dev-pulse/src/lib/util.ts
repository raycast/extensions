import { execFile } from "node:child_process";
import { homedir } from "node:os";

export function expandHome(p: string | undefined, fallback: string): string {
  const value = p?.trim() || fallback;
  return value.startsWith("~") ? homedir() + value.slice(1) : value;
}

export function run(
  file: string,
  args: string[],
  options: { timeoutMs?: number; okExitCodes?: number[] } = {},
): Promise<string> {
  const { timeoutMs = 8000, okExitCodes = [] } = options;
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (!error) return resolve(stdout);
      const code = (error as { code?: unknown }).code;
      if (typeof code === "number" && okExitCodes.includes(code)) resolve(stdout);
      else reject(error);
    });
  });
}

export function compact(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
