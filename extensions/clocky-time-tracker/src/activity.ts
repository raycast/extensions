import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export function idleMilliseconds(output: string) {
  const match = /"HIDIdleTime"\s*=\s*(\d+)\s*$/m.exec(output);
  if (!match) return undefined;
  const ms = Math.floor(Number(match[1]) / 1_000_000);
  return Number.isSafeInteger(ms) ? ms : undefined;
}

// Only the elapsed time since input is used. Never request events, window titles or app names.
export async function readIdleTime() {
  try {
    const { stdout } = await run("/usr/sbin/ioreg", ["-r", "-c", "IOHIDSystem", "-d", "1", "-l"], { timeout: 2000 });
    return idleMilliseconds(stdout);
  } catch {
    return undefined;
  }
}
