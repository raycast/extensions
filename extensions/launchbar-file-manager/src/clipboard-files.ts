import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const WRITE_SCRIPT = [
  'use framework "AppKit"',
  "use scripting additions",
  "on run argv",
  "set pb to current application's NSPasteboard's generalPasteboard()",
  "pb's clearContents()",
  "set urls to current application's NSMutableArray's array()",
  "repeat with p in argv",
  "urls's addObject:(current application's NSURL's fileURLWithPath:(contents of p))",
  "end repeat",
  "set ok to (pb's writeObjects:urls) as boolean",
  "delay 0.2",
  "return ok",
  "end run",
];

const COUNT_SCRIPT = [
  'use framework "AppKit"',
  "use scripting additions",
  "set pb to current application's NSPasteboard's generalPasteboard()",
  "set urls to pb's readObjectsForClasses:{current application's NSURL} options:{NSPasteboardURLReadingFileURLsOnlyKey:true}",
  "return count of (urls as list)",
];

function osascriptArgs(lines: string[]): string[] {
  return lines.flatMap((line) => ["-e", line]);
}

export async function copyFilesToClipboard(paths: string[]): Promise<number> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) throw new Error("Nothing to copy");
  await execFileAsync("osascript", [...osascriptArgs(WRITE_SCRIPT), ...unique]);
  const { stdout } = await execFileAsync(
    "osascript",
    osascriptArgs(COUNT_SCRIPT),
  );
  const copied = Number.parseInt(stdout.trim(), 10);
  if (copied !== unique.length) {
    throw new Error(`Clipboard holds ${copied} of ${unique.length} files`);
  }
  return copied;
}
