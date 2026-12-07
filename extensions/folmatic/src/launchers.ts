import { closeMainWindow } from "@raycast/api";
import { spawn } from "node:child_process";

/** Folmatic's bundle identifier. */
export const FOLMATIC = "app.folmatic.Folmatic";

/**
 * Starts a helper process that survives Raycast closing.
 *
 * Raycast kills the extension's process the moment its window closes — either
 * because we asked it to, or because the app we just launched stole focus.
 * Detaching the child, and spawning it *before* closing the window, is what
 * keeps the work from being cut off half-way.
 */
function spawnDetached(file: string, args: string[]) {
  const child = spawn(file, args, { detached: true, stdio: "ignore" });
  child.unref();
}

/** Shell command that changes to `folder`. */
export const cdCommand = (folder: string) => `cd ${JSON.stringify(folder)}`;

/** Opens a new iTerm tab — or a window, if iTerm has none — and runs `command`. */
export async function runInITerm(command: string) {
  // `activate` comes last: bringing iTerm forward any earlier ends this process
  // before the text is written, leaving an empty tab behind.
  const script = `
    tell application "iTerm"
      if not (exists current window) then
        set targetSession to current session of (create window with default profile)
      else
        tell current window
          set targetSession to current session of (create tab with default profile)
        end tell
      end if
      tell targetSession to write text ${JSON.stringify(command)}
      activate
    end tell
  `;

  spawnDetached("/usr/bin/osascript", ["-e", script]);
  await closeMainWindow();
}

/** Opens `path` (or a URL) in the app with the given bundle identifier. */
export async function openWith(path: string, bundleId: string) {
  spawnDetached("/usr/bin/open", ["-b", bundleId, path]);
  await closeMainWindow();
}
