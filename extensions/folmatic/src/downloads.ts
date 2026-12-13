import { getPreferenceValues } from "@raycast/api";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { expandTilde } from "./paths";

export interface Download {
  path: string;
  name: string;
  /** When the item arrived in the folder (ctime changes on download/move). */
  added: Date;
  size: number;
  isDirectory: boolean;
}

/** Browsers' in-progress files. */
const PARTIAL = /\.(download|crdownload|part|partial)$/i;

export function downloadsFolder(): string {
  const pref = getPreferenceValues<Preferences>().folmaticDownloadsFolder;
  const folder = expandTilde(pref?.trim() || "~/Downloads");
  try {
    return realpathSync(folder);
  } catch {
    return folder;
  }
}

/** Items in the Downloads folder, newest first. */
export function recentDownloads(limit = 50): Download[] {
  const folder = downloadsFolder();
  const items: Download[] = [];
  for (const name of readdirSync(folder)) {
    if (name.startsWith(".") || PARTIAL.test(name)) continue;
    const path = join(folder, name);
    try {
      const stat = statSync(path);
      items.push({
        path,
        name,
        added: new Date(Math.max(stat.ctimeMs, stat.birthtimeMs)),
        size: stat.size,
        isDirectory: stat.isDirectory(),
      });
    } catch {
      // Vanished or unreadable; skip it.
    }
  }
  return items
    .sort((a, b) => b.added.getTime() - a.added.getTime())
    .slice(0, limit);
}
