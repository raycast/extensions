import { execFile } from "node:child_process";

// Raycast's own toast is gone by the time a background download ends, so the worker says so through the system.
// The message and title travel as arguments, never inside the script text, so a title cannot run as AppleScript.

const NOTIFY_TIMEOUT_MS = 5_000;

/** A system notification on macOS; resolves without doing anything elsewhere. Never rejects. */
export function notify(title: string, message: string): Promise<void> {
  if (process.platform !== "darwin") return Promise.resolve();
  return new Promise((resolve) => {
    try {
      execFile(
        "/usr/bin/osascript",
        [
          "-e",
          "on run argv",
          "-e",
          "display notification (item 1 of argv) with title (item 2 of argv)",
          "-e",
          "end run",
          message,
          title,
        ],
        { timeout: NOTIFY_TIMEOUT_MS, windowsHide: true },
        () => resolve(),
      );
    } catch {
      resolve();
    }
  });
}
