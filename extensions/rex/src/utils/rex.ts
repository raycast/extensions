import os from "node:os";
import { getApplications, getSelectedFinderItems, showToast, Toast } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import {
  buildNewSessionScript,
  buildOpenFoldersScript,
  FRONTMOST_FINDER_FOLDER_SCRIPT,
  isAppleEventPermissionError,
  OpenInMode,
  REX_BUNDLE_ID,
} from "./applescript";
import { normalizeSessionName, resolveDirectories, selectTargetDirectories } from "./paths";

export async function ensureRexInstalled(): Promise<boolean> {
  const applications = await getApplications();
  const installed = applications.some((app) => app.bundleId === REX_BUNDLE_ID || app.name === "Rex");

  if (!installed) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Rex is not installed",
      message: "Install Rex to use this command.",
    });
    return false;
  }

  return true;
}

export async function createRexSession(rawName?: string): Promise<void> {
  const name = normalizeSessionName(rawName);
  const script = buildNewSessionScript(Boolean(name));
  await runAppleScript(script, name ? [name] : []);
}

export async function openFoldersInRex(folders: string[], mode: OpenInMode): Promise<void> {
  const script = buildOpenFoldersScript(mode);
  await runAppleScript(script, folders);
}

export async function getFinderTargetDirectories(): Promise<string[]> {
  try {
    const selectedItems = await getSelectedFinderItems();
    const resolvedSelection = resolveDirectories(selectedItems.map((item) => item.path));
    if (resolvedSelection.length > 0) {
      return resolvedSelection;
    }
  } catch {
    // Finder may not be frontmost or may have no selection; fall back to the frontmost Finder window.
  }

  let frontFolder: string | undefined;
  try {
    frontFolder = await runAppleScript(FRONTMOST_FINDER_FOLDER_SCRIPT);
  } catch (error) {
    if (isAppleEventPermissionError(error)) {
      throw new Error(
        "Finder automation permission is required. Enable Finder access for Raycast in System Settings → Privacy & Security → Automation.",
      );
    }
    // Finder may not be running or accessible; fall back to home directory.
  }

  return selectTargetDirectories([], frontFolder, os.homedir());
}
