import { environment } from "@raycast/api";
import { execFile } from "child_process";
import { constants, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from "fs";
import { copyFile } from "fs/promises";
import { basename, dirname, join } from "path";
import { promisify } from "util";

import { withEditsNow } from "./library";
import {
  type Asset,
  clipboardImageName,
  copiesOriginal,
  exportedMedia,
  exportsOriginal,
  freeName,
  freeNames,
  pickExportedFile,
} from "./model";
import { LONG_WORK_MS, exportFromPhotos } from "./photos-app";

const execFileAsync = promisify(execFile);

/** Exports kept for the clipboard: each is a full-size copy of a private photo, so only the newest stay. */
const KEPT_EXPORTS = 10;
/** Exports kept for Open with, apart from the clipboard's so neither evicts the other's. */
const KEPT_OPENED = 10;
/**
 * Desktop pictures kept: macOS reads the file while it is the picture, and a Space not shown when
 * it was set may still show an earlier one.
 */
const KEPT_DESKTOP_PICTURES = 5;

function folder(name: string): string {
  const path = join(environment.supportPath, name);
  mkdirSync(path, { recursive: true });
  return path;
}

/** The folder chosen for exports is not there: the preference names a folder that was moved, or a disk not connected. */
export class ExportFolderError extends Error {
  constructor(folder: string) {
    super(`The export folder ${folder} doesn't exist. Choose another in the extension's preferences.`);
    this.name = "ExportFolderError";
  }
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

function pruneExports(root: string, kept: number) {
  const entries = readdirSync(root)
    .map((name) => ({ name, time: statSync(join(root, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  for (const entry of entries.slice(kept)) rmSync(join(root, entry.name), { recursive: true, force: true });
}

/** Exports the item into a new folder of `root`'s, keeping only the newest `kept` of them. */
async function exportKept(rootName: string, kept: number, asset: Asset, originals: boolean): Promise<string> {
  const root = folder(rootName);
  // A new folder each time: an earlier copy of the same item may still be on the clipboard, or open.
  const target = join(root, `${asset.uuid}-${Date.now()}`);
  try {
    const file = await exportInto(target, asset, originals);
    pruneExports(root, kept);
    return file;
  } catch (error) {
    rmSync(target, { recursive: true, force: true });
    throw error;
  }
}

/**
 * A file of the item for the clipboard, exported from Photos each time so it carries the current
 * edits: an unedited PNG, JPEG, GIF or video as its original, anything else as Photos' rendered JPEG.
 */
export const exportForClipboard = async (asset: Asset) =>
  exportKept("exports", KEPT_EXPORTS, asset, copiesOriginal(await withEditsNow(asset)));

/** Files exported for another app, by item and edits: the same item, edited no further, is exported once while its file lasts. */
const opened = new Map<string, string>();

/** Exports for another app still running, by the same key: an open while one runs waits for it. */
const opening = new Map<string, Promise<string>>();

/** A file of the item for another app: an unedited item as its original, in its own format; an edited one as Photos renders it. */
export async function exportForOpening(asset: Asset): Promise<string> {
  const { edited, editedAt } = await withEditsNow(asset);
  const key = `${asset.uuid} ${edited} ${editedAt ?? ""}`;
  const kept = opened.get(key);
  // Gone when newer exports made way.
  if (kept && existsSync(kept)) return kept;
  let pending = opening.get(key);
  if (!pending) {
    pending = exportKept("opened", KEPT_OPENED, asset, !edited)
      .then((file) => {
        opened.set(key, file);
        return file;
      })
      .finally(() => opening.delete(key));
    opening.set(key, pending);
  }
  return pending;
}

/** The item as Photos renders it, edits included, kept where macOS can read it while it is the desktop picture. */
export const exportDesktopPicture = (asset: Asset) =>
  exportKept("desktop-pictures", KEPT_DESKTOP_PICTURES, asset, false);

/**
 * The photo as Photos renders it, edits included, while `use` reads it; removed after. For a photo
 * the library keeps no preview of.
 */
export const withRenderedImage = <T>(asset: Asset, use: (file: string) => Promise<T>, signal?: AbortSignal) =>
  inScratchFolder("rendered", asset, async (target) => use(await exportInto(target, asset, false, signal)));

/**
 * Runs `work` in a new folder of `rootName`'s for the item, removed after, as is what an earlier run
 * left there and never cleared.
 */
async function inScratchFolder<T>(rootName: string, asset: Asset, work: (target: string) => Promise<T>): Promise<T> {
  const root = folder(rootName);
  sweepStale(root);
  // A folder of its own, made before `try`: two runs for the same item never share one, and one
  // that fails to make it never removes another's.
  const target = mkdtempSync(join(root, `${asset.uuid}-`));
  try {
    return await work(target);
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
}

/**
 * Removes what an export left in `root` and never cleared (its command unloaded while Photos
 * worked): only what is older than the longest an export may run, so never one still running.
 */
export function sweepStale(root: string, maxAgeMs = LONG_WORK_MS, now = Date.now()) {
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    try {
      if (now - statSync(path).mtimeMs > maxAgeMs) rmSync(path, { recursive: true, force: true });
    } catch {
      // Removed meanwhile by its own export.
    }
  }
}

/**
 * Exports the item into `destination` as Photos' Export does: with its edits, or its unmodified
 * original (a Live Photo's with its movie). A file of the same name already there stays, and the
 * new ones are numbered as Finder's Keep Both does, one number for them all. Resolves to the files written.
 */
export async function exportToFolder(asset: Asset, destination: string, originals: boolean): Promise<string[]> {
  if (!existsSync(destination)) throw new ExportFolderError(destination);
  return inScratchFolder("staging", asset, async (staging) => {
    // Unmodified originals whatever the edits; otherwise the edits as they are now decide.
    const wholeOriginals = originals || exportsOriginal(await withEditsNow(asset), false);
    await exportFromPhotos(asset.id, staging, wholeOriginals);
    const names = exportedMedia(readdirSync(staging));
    if (names.length === 0) throw new Error("Photos exported no file for this item");
    const targets = freeNames(names, (candidate) => existsSync(join(destination, candidate)));
    const written: string[] = [];
    try {
      for (const [i, name] of names.entries()) {
        const target = join(destination, targets[i]);
        // A clone where the disk allows it, never over a file that appeared meanwhile, and off the
        // extension's thread: a long video copied to another disk takes a while.
        await copyFile(join(staging, name), target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
        written.push(target);
      }
    } catch (error) {
      // All or nothing: a Live Photo's still without its movie would be half an export, and a retry another copy.
      for (const file of written) rmSync(file, { force: true });
      throw error;
    }
    return written;
  });
}

/**
 * A folder for files on their way into Photos. An image read from the clipboard waits in it, and
 * moves to `imported` for the import, where it stays when the library points at it rather than
 * keeping its own copy.
 */
const clipboardFolder = (imported = false) => folder(imported ? join("clipboard", "imported") : "clipboard");

/** Removes the clipboard images saved by an earlier Import and never imported. */
export function removeWaitingClipboardImages() {
  const root = clipboardFolder();
  for (const name of readdirSync(root)) if (name !== "imported") rmSync(join(root, name), { force: true });
}

/** Where the clipboard's image is saved for an import, without the extension its format adds. */
export const clipboardImagePath = (now = new Date()) => join(clipboardFolder(), clipboardImageName(now));

/**
 * The files to import, a clipboard image among them moved where it stays once imported: before the
 * import, as a library that doesn't copy what it imports points at the file where it was.
 */
export function filesToImport(files: string[]): string[] {
  const waiting = clipboardFolder();
  return files.map((file) =>
    dirname(file) !== waiting || !existsSync(file) ? file : moveInto(file, clipboardFolder(true)),
  );
}

/** Moves a file into `folder` under a name free there, numbered as Finder's Keep Both does; returns where it went. */
function moveInto(file: string, folder: string): string {
  const target = join(
    folder,
    freeName(basename(file), (name) => existsSync(join(folder, name))),
  );
  renameSync(file, target);
  return target;
}

const isImportedClipboardImage = (file: string) => dirname(file) === clipboardFolder(true);

/**
 * After an import Photos refused: its clipboard images go back to wait, where the next Import
 * removes them, so `imported` holds only what Photos took. Returns the files as they are now.
 */
export function returnUnimported(files: string[]): string[] {
  return files.map((file) =>
    !isImportedClipboardImage(file) || !existsSync(file) ? file : moveInto(file, clipboardFolder()),
  );
}

/** After an import into a library that keeps its own copy of what it imports: its clipboard images, no longer needed. */
export function removeImportedCopies(files: string[]) {
  for (const file of files) if (isImportedClipboardImage(file)) rmSync(file, { force: true });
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
