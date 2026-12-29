import { getApplications, getSelectedFinderItems, showToast, Toast } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REX_BUNDLE_ID } from "./rex";

export type OpenInMode = "tab" | "session";

export function normalizeSessionName(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export function resolveDirectories(paths: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawPath of paths) {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      continue;
    }

    const resolved = path.resolve(trimmed);
    let isDirectory: boolean;
    try {
      isDirectory = fs.statSync(resolved).isDirectory();
    } catch {
      continue;
    }

    const directory = isDirectory ? resolved : path.dirname(resolved);
    if (!seen.has(directory)) {
      seen.add(directory);
      result.push(directory);
    }
  }

  return result;
}

export function selectTargetDirectories(
  selectedPaths: string[],
  frontmostFolder: string | undefined,
  fallbackDir: string,
): string[] {
  const fromSelection = resolveDirectories(selectedPaths);
  if (fromSelection.length > 0) {
    return fromSelection;
  }

  if (frontmostFolder) {
    const fromWindow = resolveDirectories([frontmostFolder]);
    if (fromWindow.length > 0) {
      return fromWindow;
    }
  }

  return [path.resolve(fallbackDir)];
}

export function isAppleEventPermissionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const stderr = typeof error === "object" && error !== null && "stderr" in error ? String(error.stderr) : "";
  const combined = `${message}\n${stderr}`;
  return /\(-1743\)|not authorized to send apple events/i.test(combined);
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

export const FRONTMOST_FINDER_FOLDER_SCRIPT = `if application "Finder" is not running then
  return ""
end if
tell application "Finder"
  if (count of Finder windows) is 0 then
    return ""
  end if
  try
    return POSIX path of (target of front Finder window as alias)
  on error
    return ""
  end try
end tell`;

export async function ensureRexInstalled(): Promise<boolean> {
  const applications = await getApplications();
  const installed = applications.some(
    (app) => app.bundleId === REX_BUNDLE_ID || app.name === "Rex" || app.name === "Rex Beta",
  );

  if (!installed) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Rex Is Not Installed",
      message: "Install Rex to use this command.",
    });
    return false;
  }

  return true;
}

export async function createQuickSession(rawName?: string): Promise<void> {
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
    throw error;
  }

  return selectTargetDirectories([], frontFolder, os.homedir());
}
