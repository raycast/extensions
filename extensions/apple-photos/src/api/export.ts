import { environment } from "@raycast/api";
import { execFile } from "child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "fs";
import { join } from "path";
import { promisify } from "util";

import { isEdited } from "./library";
import { type Asset, copiesOriginal, pickExportedFile } from "./model";
import { exportFromPhotos } from "./photos-app";

const execFileAsync = promisify(execFile);

/** Exports kept for the clipboard: each is a full-size copy of a private photo, so only the newest stay. */
const KEPT_EXPORTS = 10;

function folder(name: string): string {
  const path = join(environment.supportPath, name);
  mkdirSync(path, { recursive: true });
  return path;
}

/** Exports the item into an emptied `target` and returns the file to use. */
async function exportInto(target: string, asset: Asset, originals: boolean, signal?: AbortSignal): Promise<string> {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target);
  await exportFromPhotos(asset.id, target, originals, signal);
  const file = pickExportedFile(readdirSync(target), asset.kind);
  if (!file) throw new Error("Photos exported no file for this item");
  return join(target, file);
}

function pruneExports(root: string) {
  const entries = readdirSync(root)
    .map((name) => ({ name, time: statSync(join(root, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  for (const entry of entries.slice(KEPT_EXPORTS)) rmSync(join(root, entry.name), { recursive: true, force: true });
}

/**
 * A file of the item for the clipboard, exported from Photos each time so it carries the current
 * edits: an unedited PNG, JPEG, GIF or video as its original, anything else as Photos' rendered JPEG.
 */
export async function exportForClipboard(asset: Asset): Promise<string> {
  // The grid read the edit state when it loaded: an edit made in Photos since then must reach the copy.
  const current = { ...asset, edited: (await isEdited(asset.uuid).catch(() => undefined)) ?? asset.edited };
  const root = folder("exports");
  // A new folder each time: an earlier copy of the same item may still be on the clipboard.
  const target = join(root, `${asset.uuid}-${Date.now()}`);
  try {
    const file = await exportInto(target, asset, copiesOriginal(current));
    pruneExports(root);
    return file;
  } catch (error) {
    rmSync(target, { recursive: true, force: true });
    throw error;
  }
}

/** Fallback thumbnails being exported, by item. */
const pendingThumbnails = new Map<string, Promise<string>>();

/**
 * A 400 px thumbnail exported from Photos, for a photo the library keeps no thumbnail for: slow
 * (an export and a resize), so the grid asks for it only when Photos' own is missing.
 */
export async function exportThumbnail(asset: Asset, signal?: AbortSignal): Promise<string> {
  const root = folder("fallback-thumbnails");
  const path = join(root, `${asset.uuid}.jpg`);
  for (;;) {
    if (existsSync(path)) return path;
    // The grid and Show Details may ask for the same one: both wait for a single export.
    let pending = pendingThumbnails.get(asset.uuid);
    if (!pending) {
      // Cleared once settled, whichever way: a failure before the export starts must not stick.
      pending = exportThumbnailFile(asset, root, path, signal).finally(() => pendingThumbnails.delete(asset.uuid));
      pendingThumbnails.set(asset.uuid, pending);
    }
    try {
      return await pending;
    } catch (error) {
      // Another caller's export was cancelled under this one: while this caller still wants it, start its own.
      if (signal?.aborted || !(error instanceof Error && error.name === "AbortError")) throw error;
    }
  }
}

async function exportThumbnailFile(asset: Asset, root: string, path: string, signal?: AbortSignal): Promise<string> {
  // A folder of its own: a cancelled export of the same item may still be clearing its folder.
  const temp = mkdtempSync(join(root, `export-${asset.uuid}-`));
  try {
    const file = await exportInto(temp, asset, false, signal);
    await execFileAsync("/usr/bin/sips", ["-s", "format", "jpeg", "-Z", "400", file, "--out", path], { signal });
    return path;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** Removes what the previous version cached and never evicted: full-size JPEGs of every photo it copied, and its thumbnails. */
export function removeLegacyCache() {
  for (const name of ["originals", "thumbnails"]) {
    rmSync(join(environment.supportPath, name), { recursive: true, force: true });
  }
}
