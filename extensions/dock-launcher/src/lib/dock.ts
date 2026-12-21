import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parse as parsePlist } from "plist";
import { AppItem, DockItem, normalize } from "./items";

const execFileAsync = promisify(execFile);

const FINDER_PATH = "/System/Library/CoreServices/Finder.app";

type DockTile = {
  "tile-type"?: string;
  "tile-data"?: {
    "file-label"?: string;
    "bundle-identifier"?: string;
    "file-data"?: { _CFURLString?: string };
  };
};

function tilePath(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const path = url.startsWith("file://") ? fileURLToPath(url) : url;
  return path.length > 1 ? path.replace(/\/$/, "") : path;
}

export function appItem(name: string, path: string, bundleId?: string): AppItem {
  return { id: randomUUID(), type: "app", name, path, bundleId };
}

/** Reads the apps pinned to the macOS Dock, in Dock order. Dock spacers become separators. */
export async function readDock(): Promise<DockItem[]> {
  // `defaults export` goes through cfprefsd, so it sees changes the Dock has not flushed to disk yet.
  const { stdout } = await execFileAsync("/usr/bin/defaults", ["export", "com.apple.dock", "-"], {
    maxBuffer: 32 * 1024 * 1024,
  });
  const prefs = parsePlist(stdout) as { "persistent-apps"?: DockTile[] };

  // Finder is always the first Dock icon but is not stored in the preferences.
  const items: DockItem[] = [appItem("Finder", FINDER_PATH, "com.apple.finder")];

  for (const tile of prefs["persistent-apps"] ?? []) {
    const type = tile["tile-type"] ?? "";
    if (type.endsWith("spacer-tile")) {
      items.push({ id: randomUUID(), type: "separator" });
      continue;
    }
    const data = tile["tile-data"];
    const path = tilePath(data?.["file-data"]?._CFURLString);
    if (!path) continue;
    const name = data?.["file-label"] ?? path.replace(/^.*\//, "").replace(/\.app$/, "");
    items.push(appItem(name, path, data?.["bundle-identifier"]));
  }

  return normalize(items);
}
