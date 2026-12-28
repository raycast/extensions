import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const REX_BUNDLE_ID = "com.superlogical.rex";

export type OpenInMode = "tab" | "session";

export async function runAppleScript(script: string, args: string[] = []): Promise<string> {
  const cmdArgs = ["-e", script, ...(args.length > 0 ? ["--", ...args] : [])];
  const { stdout } = await execFileAsync("osascript", cmdArgs);
  return stdout.trim();
}

export function buildNewSessionScript(hasName: boolean): string {
  if (!hasName) {
    return `tell application id "${REX_BUNDLE_ID}"
  new session
  activate
end tell`;
  }

  return `on run argv
  set sessionName to item 1 of argv
  tell application id "${REX_BUNDLE_ID}"
    new session named sessionName
    activate
  end tell
end run`;
}

export function buildOpenFoldersScript(mode: OpenInMode): string {
  if (mode === "session") {
    return `on run argv
  set folderFiles to {}
  repeat with p in argv
    set end of folderFiles to POSIX file (contents of p)
  end repeat
  tell application id "${REX_BUNDLE_ID}"
    repeat with f in folderFiles
      new session at (contents of f)
    end repeat
    activate
  end tell
end run`;
  }

  return `on run argv
  set folderFiles to {}
  repeat with p in argv
    set end of folderFiles to POSIX file (contents of p)
  end repeat
  tell application id "${REX_BUNDLE_ID}"
    open folderFiles
    activate
  end tell
end run`;
}

export const FRONTMOST_FINDER_FOLDER_SCRIPT = `tell application "Finder"
  if (count of Finder windows) is 0 then
    return ""
  end if
  try
    return POSIX path of (target of front Finder window as alias)
  on error
    return ""
  end try
end tell`;
