import { statSync } from "node:fs";
import { dirname } from "node:path";
import { getFrontmostApplication, getSelectedFinderItems } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

// WarpDrive (a Finder-style file manager) answers the same two questions over AppleScript:
// `selected paths` and `current folder` of its active pane, empty for a server.
// Only these fixed bundle IDs go into the script, never the value reported by the system.
const WARPDRIVE_IDS = ["com.tarikkavaz.WarpDrive", "com.tarikkavaz.WarpDrive.debug"] as const;
type WarpDriveId = (typeof WARPDRIVE_IDS)[number];

async function warpDriveId(): Promise<WarpDriveId | undefined> {
  try {
    const front = await getFrontmostApplication();
    return WARPDRIVE_IDS.find((id) => id === front.bundleId);
  } catch {
    return undefined;
  }
}

// Throws with a WarpDrive-specific message, so the command reports it instead of falling back to Finder.
async function askWarpDrive(id: WarpDriveId, property: "selected paths" | "current folder"): Promise<string[]> {
  try {
    const text = await runAppleScript(`
      tell application id "${id}" to set answer to ${property}
      set AppleScript's text item delimiters to linefeed
      return answer as text
    `);
    return text.split("\n").filter((p) => p.length > 0);
  } catch (e) {
    throw new Error(`WarpDrive did not answer: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

// The selected Finder items, exactly as selected; empty when Finder is not frontmost or nothing is selected.
// WarpDrive in front: its selection instead.
async function selectedPaths(): Promise<string[]> {
  const warpDrive = await warpDriveId();
  if (warpDrive) return askWarpDrive(warpDrive, "selected paths");
  try {
    return (await getSelectedFinderItems()).map((i) => i.path);
  } catch {
    return [];
  }
}

async function frontWindowDir(): Promise<string> {
  const warpDrive = await warpDriveId();
  if (warpDrive) {
    // Empty when the active pane shows a server: say so rather than use an unrelated Finder folder.
    const [folder] = await askWarpDrive(warpDrive, "current folder");
    if (!folder) throw new Error("WarpDrive's active pane is not a local folder");
    return folder;
  }
  const front = await runAppleScript(`
    tell application "Finder"
      if (count of Finder windows) > 0 then
        return POSIX path of (target of front Finder window as alias)
      end if
      return POSIX path of (path to desktop folder)
    end tell
  `);
  return front.replace(/\/$/, "") || "/";
}

// The folders to open: the Finder selection (a selected file contributes its folder),
// else the folder of the front Finder window, else the Desktop.
export async function getFinderDirs(): Promise<string[]> {
  const dirs = [...new Set((await selectedPaths()).map((p) => (isDir(p) ? p : dirname(p))))];
  return dirs.length > 0 ? dirs : [await frontWindowDir()];
}

// The selected files only, for commands that open a file. Empty when no file is selected.
export async function getFinderFiles(): Promise<string[]> {
  return (await selectedPaths()).filter((p) => !isDir(p));
}

// The selection as is (files and folders), else the front window's folder: what a diff is taken of.
export async function getFinderPaths(): Promise<string[]> {
  const paths = await selectedPaths();
  return paths.length > 0 ? paths : [await frontWindowDir()];
}
