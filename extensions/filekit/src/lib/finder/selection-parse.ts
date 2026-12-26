/** Turns linefeed-separated POSIX paths from AppleScript into clean absolute paths. */
export function parsePathList(output: string): string[] {
  return [
    ...new Set(
      output
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.startsWith("/"))
        .map((line) => (line.length > 1 && line.endsWith("/") ? line.slice(0, -1) : line)),
    ),
  ];
}

export const SELECTION_SCRIPT = `tell application "Finder"
  set out to ""
  repeat with anItem in (get selection)
    try
      set out to out & POSIX path of (anItem as alias) & linefeed
    end try
  end repeat
  return out
end tell`;

export const OPEN_WINDOWS_SCRIPT = `tell application "Finder"
  set out to ""
  repeat with w in Finder windows
    try
      set out to out & POSIX path of (target of w as alias) & linefeed
    end try
  end repeat
  return out
end tell`;
