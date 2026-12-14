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
