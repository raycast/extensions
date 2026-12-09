import { closeMainWindow, getApplications, getPreferenceValues, open, showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Fuwa's bundle id. It kept the id from its "Wherever" days. */
export const FUWA_BUNDLE_ID = "com.anthony.Wherever";

/** Where people can download Fuwa. */
export const DOWNLOAD_URL = "https://fuwa-mac.vercel.app";

/** True if Fuwa is on this Mac. */
export async function isFuwaInstalled(): Promise<boolean> {
  const apps = await getApplications();
  if (apps.some((app) => app.bundleId === FUWA_BUNDLE_ID)) return true;

  // Builds run from Xcode live outside the folders Raycast looks in,
  // so ask macOS directly too.
  try {
    const { stdout } = await run("/usr/bin/osascript", [
      "-l",
      "JavaScript",
      "-e",
      `ObjC.import("AppKit"); const url = $.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier("${FUWA_BUNDLE_ID}"); url.isNil() ? "" : url.path.js`,
    ]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Sends a fuwa:// link to the app. For no-view commands: if Fuwa isn't
 * installed, says so and opens the download page instead.
 */
export async function sendToFuwa(path: string, hud?: string): Promise<void> {
  if (!(await isFuwaInstalled())) {
    await open(DOWNLOAD_URL);
    await showHUD("Fuwa isn't installed yet. Opening the download page");
    return;
  }
  // Hide Raycast first, so the capture uses the display of the app you were in.
  await closeMainWindow({ clearRootSearch: true });
  // Let macOS pick the app that handles fuwa:// links. Naming the bundle id
  // here could launch an old copy of Fuwa that doesn't know the links.
  await open(`fuwa://${path}`);
  if (hud) await showHUD(hud);
}

/**
 * The folder Fuwa saves to: its own setting, else this extension's
 * Save Folder preference, else the Desktop.
 */
export async function fuwaSaveFolder(): Promise<string> {
  try {
    const { stdout } = await run("/usr/bin/defaults", ["read", FUWA_BUNDLE_ID, "saveFolder"]);
    const folder = stdout.trim();
    if (folder) return folder;
  } catch {
    // Not set: Fuwa only stores it once you pick a folder in its Settings.
  }
  const { saveFolder } = getPreferenceValues<Preferences>();
  if (saveFolder?.trim()) return saveFolder.trim();
  return join(homedir(), "Desktop");
}
