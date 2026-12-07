import {
  Toast,
  closeMainWindow,
  getApplications,
  open,
  showToast,
} from "@raycast/api";
import { spawn } from "node:child_process";

/** Folmatic's bundle identifier. */
export const FOLMATIC = "app.folmatic.Folmatic";

const ITERM = "com.googlecode.iterm2";

/** Whether iTerm2 is installed; if the list of apps can't be read, it's tried anyway. */
async function isITermInstalled(): Promise<boolean> {
  try {
    const apps = await getApplications();
    return apps.some((app) => app.bundleId === ITERM);
  } catch {
    return true;
  }
}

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

/**
 * Quotes `value` as one word for a POSIX shell. Inside single quotes nothing is
 * special (no `$(…)`, backticks or `$VAR`), so a folder name can't run code;
 * a `'` itself ends the quote, is escaped, and opens a new one.
 */
export const shellQuote = (value: string) =>
  `'${value.replace(/'/g, `'\\''`)}'`;

/** Shell command that changes to `folder`. */
export const cdCommand = (folder: string) => `cd ${shellQuote(folder)}`;

/**
 * Opens a new iTerm tab — or a window, if iTerm has none — and runs `command`.
 * The command is passed to the script as an argument (`argv`), never pasted
 * into its source, so no text in it can change what the AppleScript does.
 */
export async function runInITerm(command: string) {
  if (!(await isITermInstalled())) {
    await showToast({
      style: Toast.Style.Failure,
      title: "iTerm2 isn't installed",
      message: "Install it, or use Folmatic's own terminal instead.",
      primaryAction: {
        title: "Download iTerm2",
        onAction: () => open("https://iterm2.com/downloads.html"),
      },
    });
    return;
  }
  // `activate` comes last: bringing iTerm forward any earlier ends this process
  // before the text is written, leaving an empty tab behind.
  const script = `
  on run argv
    tell application "iTerm"
      if not (exists current window) then
        set targetSession to current session of (create window with default profile)
      else
        tell current window
          set targetSession to current session of (create tab with default profile)
        end tell
      end if
      tell targetSession to write text (item 1 of argv)
      activate
    end tell
  end run
  `;

  spawnDetached("/usr/bin/osascript", ["-e", script, command]);
  await closeMainWindow();
}

/** Opens `path` (or a URL) in the app with the given bundle identifier. */
export async function openWith(path: string, bundleId: string) {
  spawnDetached("/usr/bin/open", ["-b", bundleId, path]);
  await closeMainWindow();
}
