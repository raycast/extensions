import { getSelectedFinderItems } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function getSelectedFinderPaths(): Promise<string[]> {
  return getSelectedFinderItems()
    .then((items) => {
      return items.map((item) => item.path);
    })
    .catch(() => {
      return [];
    });
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "reason" in error) return getErrorMessage(error.reason);
  return String(error);
}

const COPY_FILES_SCRIPT = `
ObjC.import("AppKit");
function run(argv) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  pasteboard.clearContents;
  const urls = $.NSMutableArray.alloc.init;
  argv.forEach(function (path) { urls.addObject($.NSURL.fileURLWithPath(path)); });
  if (!pasteboard.writeObjects(urls)) throw new Error("Could not write to the clipboard");
}
`;

/**
 * Puts several files on the clipboard at once, which Raycast's Clipboard API cannot do.
 * The paths travel as arguments rather than being interpolated into the script, so any
 * character in a file name is safe.
 */
export async function copyFilesToClipboard(paths: string[]): Promise<void> {
  await execFileAsync("osascript", ["-l", "JavaScript", "-e", COPY_FILES_SCRIPT, ...paths]);
}
