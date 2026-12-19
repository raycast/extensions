import { getSelectedFinderItems } from "@raycast/api";
import { FileKitError } from "../errors";
import { runAppleScript } from "../shell/run";
import { isPermissionError } from "./context";
import { OPEN_WINDOWS_SCRIPT, parsePathList, SELECTION_SCRIPT } from "./selection-parse";

function strip(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

/** Selected Finder items. Throws "selection-empty" with a hint when nothing is selected. */
export async function getSelection(): Promise<string[]> {
  try {
    const items = await getSelectedFinderItems();
    if (items.length > 0) {
      return [...new Set(items.map((i) => strip(i.path)))];
    }
  } catch {
    // Finder wasn't frontmost; ask it directly below.
  }
  let output = "";
  try {
    output = await runAppleScript(SELECTION_SCRIPT, [], { timeoutMs: 5_000 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isPermissionError(message)) {
      throw new FileKitError(
        "finder-permission-denied",
        "Raycast isn't allowed to control Finder",
        "Allow it in System Settings → Privacy & Security → Automation.",
      );
    }
  }
  const paths = parsePathList(output);
  if (paths.length === 0) {
    throw new FileKitError("selection-empty", "Nothing is selected in Finder", "Select files or folders first.");
  }
  return paths;
}

/** Folders shown in all open Finder windows, front first. Empty on any error. */
export async function getOpenFinderFolders(): Promise<string[]> {
  try {
    return parsePathList(await runAppleScript(OPEN_WINDOWS_SCRIPT, [], { timeoutMs: 5_000 }));
  } catch {
    return [];
  }
}
