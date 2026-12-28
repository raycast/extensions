import { getApplications, open, showToast, Toast, type Application } from "@raycast/api";
import { readFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

export const BUNDLE_ID = "ai.heyanur.anur-desktop";
const INSTALL_PAGE = "https://heyanur.ai";
/** Where Anur keeps the folders opened lately on this Mac, newest first. */
const RECENT_FILE = join(homedir(), "Library", "Application Support", "Anur Desktop", "recent-folders.json");

export async function findAnur(): Promise<Application | undefined> {
  return (await getApplications()).find((app) => app.bundleId === BUNDLE_ID);
}

/** Shown when Anur isn't on this Mac: how to get it. */
export async function showNotInstalled() {
  await showToast({
    style: Toast.Style.Failure,
    title: "Anur isn't installed",
    message: "brew install heyanurai/tap/anur",
    primaryAction: { title: "Open Anur Website", onAction: () => open(INSTALL_PAGE) },
  });
}

/** Opens a folder or note in Anur; a note opens inside its folder. */
export async function openInAnur(path: string): Promise<boolean> {
  const anur = await findAnur();
  if (!anur) {
    await showNotInstalled();
    return false;
  }
  await open(path, anur);
  return true;
}

/** The folders opened lately in Anur; none when it has no list yet. Any other failure is thrown. */
export async function readRecentFolders(): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(RECENT_FILE, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Error("Couldn't read Anur's list of recent folders", { cause: error });
  }
  const folders = (JSON.parse(text) as { folders?: unknown }).folders;
  if (!Array.isArray(folders)) throw new Error("Anur's list of recent folders isn't in the expected form");
  return folders.filter((f): f is string => typeof f === "string");
}
