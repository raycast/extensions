import { lstat } from "node:fs/promises";
import { isFileKitError } from "../errors";
import { getSelection } from "./selection";
import { getTargetFolder } from "./target";

/** The folder a folder-level command works on: one selected folder, else the Finder window's folder. */
export async function getWorkingFolder(defaultFolder: string): Promise<string> {
  try {
    const selection = await getSelection();
    if (selection.length === 1 && (await lstat(selection[0])).isDirectory()) {
      return selection[0];
    }
  } catch (error) {
    if (!isFileKitError(error) || error.code !== "selection-empty") throw error;
  }
  return (await getTargetFolder(defaultFolder)).path;
}

/** AppleScript that reveals and selects the given POSIX paths (passed as argv) in Finder. */
export const SELECT_IN_FINDER_SCRIPT = `on run argv
  set theItems to {}
  repeat with p in argv
    try
      set end of theItems to ((POSIX file (p as text)) as alias)
    end try
  end repeat
  if (count of theItems) is 0 then return "0"
  tell application "Finder"
    activate
    reveal theItems
    select theItems
  end tell
  return (count of theItems) as text
end run`;
