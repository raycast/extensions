import { runAppleScript } from "@raycast/utils";
import { execFileSync } from "node:child_process";

/** Seconds since the last keyboard / mouse input, or 0 when it cannot be determined. */
export function getSystemIdleSeconds(): number {
  try {
    const output = execFileSync("/usr/sbin/ioreg", ["-c", "IOHIDSystem", "-d", "4"], {
      encoding: "utf8",
      timeout: 3000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const match = output.match(/"HIDIdleTime"\s*=\s*(\d+)/);
    if (!match) return 0;
    return Number(BigInt(match[1]) / 1_000_000_000n);
  } catch {
    return 0;
  }
}

/** Shows a macOS notification. Fire and forget. */
export function showNotification(title: string, message: string) {
  runAppleScript(
    `on run argv
      display notification (item 2 of argv) with title (item 1 of argv)
    end run`,
    [title, message],
  ).catch((error) => console.error("Could not show notification", error));
}

export interface SleepPeriod {
  /** Epoch ms the Mac last went to sleep. */
  sleptAt: number;
  /** Epoch ms the Mac last woke up. */
  wokeAt: number;
}

/**
 * The Mac's most recent sleep, from the kernel's own records (`kern.sleeptime` / `kern.waketime`), or undefined
 * when it hasn't slept since booting or the values can't be read.
 */
export function getLastSleep(): SleepPeriod | undefined {
  try {
    const output = execFileSync("/usr/sbin/sysctl", ["-n", "kern.sleeptime", "kern.waketime"], {
      encoding: "utf8",
      timeout: 3000,
    });
    // Each line looks like "{ sec = 1765900000, usec = 123456 } Wed Dec 17 10:00:00 2026".
    const times = [...output.matchAll(/sec\s*=\s*(\d+),\s*usec\s*=\s*(\d+)/g)].map(
      (match) => Number(match[1]) * 1000 + Math.floor(Number(match[2]) / 1000),
    );
    if (times.length < 2 || times[0] === 0 || times[1] === 0 || times[1] < times[0]) return undefined;
    return { sleptAt: times[0], wokeAt: times[1] };
  } catch {
    return undefined;
  }
}

/** Returns true when a process (group) with the given id is still running. */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Terminates a process group started with `detached: true`, falling back to the single process. */
export function killProcessGroup(pid: number) {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGTERM");
    } catch {
      // Not running anymore.
    }
  }
}
