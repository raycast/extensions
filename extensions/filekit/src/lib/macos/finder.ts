import { runAppleScript } from "../shell/run";

/** Points the front Finder window at a folder, or opens a new window when none is open. */
export const GO_TO_FOLDER_SCRIPT = `on run argv
  set target to (POSIX file (item 1 of argv)) as alias
  tell application "Finder"
    activate
    if (count of Finder windows) is 0 or (item 2 of argv) is "new" then
      make new Finder window to target
    else
      set target of front Finder window to target
    end if
  end tell
end run`;

export function goToFolder(path: string, newWindow = false): Promise<string> {
  return runAppleScript(GO_TO_FOLDER_SCRIPT, [path, newWindow ? "new" : "front"]);
}

/** Brings the Finder window showing `path` to the front. */
export const FOCUS_WINDOW_SCRIPT = `on run argv
  tell application "Finder"
    activate
    repeat with w in Finder windows
      try
        if POSIX path of (target of w as alias) is (item 1 of argv) then
          set index of w to 1
          return "ok"
        end if
      end try
    end repeat
  end tell
  return "missing"
end run`;

export const CLOSE_WINDOW_SCRIPT = `on run argv
  tell application "Finder"
    repeat with w in Finder windows
      try
        if POSIX path of (target of w as alias) is (item 1 of argv) then
          close w
          return "ok"
        end if
      end try
    end repeat
  end tell
  return "missing"
end run`;

const withSlash = (p: string) => (p.endsWith("/") ? p : `${p}/`);

export function focusFinderWindow(path: string): Promise<string> {
  return runAppleScript(FOCUS_WINDOW_SCRIPT, [withSlash(path)]);
}

export function closeFinderWindow(path: string): Promise<string> {
  return runAppleScript(CLOSE_WINDOW_SCRIPT, [withSlash(path)]);
}
