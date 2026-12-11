/**
 * Ingest a source image into the library: hash it, measure it, copy it into the
 * library folder, and upsert its manifest entry. Part of the "read/search +
 * write the library" half — no clipboard/paste concerns live here.
 *
 * Every write goes through changeManifest (store.ts), which locks the folder,
 * so Save Meme and the grid cannot overwrite each other's changes.
 */
import { trash } from "@raycast/api";
import { execFileSync } from "child_process";
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "fs";
import { rm } from "fs/promises";
import { basename, join } from "path";
import { ensureLibraryDir, getThumbnailDir } from "./library";
import {
  changeManifest,
  findEntry,
  imageSize,
  isImagePath,
  makeThumbnail,
  MANIFEST_FILENAME,
  nameFromFilename,
  sha256,
  thumbnailPath,
  uniqueDestName,
} from "./store";
import { MemeEntry } from "./types";

/** Stable content id: sha256 of the file's bytes. */
export function sha256File(path: string): string {
  return sha256(readFileSync(path));
}

/**
 * Read pixel dimensions via macOS's built-in `sips` — avoids an image-parsing
 * dependency. macOS-only is fine (this extension is macOS-only); the numbers it
 * produces are stored in the manifest and stay platform-neutral from there.
 */
export function imageDimensions(path: string): { w: number; h: number } {
  const out = execFileSync(
    "sips",
    ["-g", "pixelWidth", "-g", "pixelHeight", path],
    { encoding: "utf8" },
  );
  const w = Number(out.match(/pixelWidth:\s*(\d+)/)?.[1]);
  const h = Number(out.match(/pixelHeight:\s*(\d+)/)?.[1]);
  if (!w || !h) throw new Error(`Could not read image dimensions from ${path}`);
  return { w, h };
}

export type AddResult = {
  id: string;
  entry: MemeEntry;
  alreadyExisted: boolean;
};

/**
 * Add (or update) an image in the library. Re-adding the same bytes is detected
 * by hash: we reuse the stored file and just refresh name/keywords/metadata,
 * so duplicates never pile up.
 */
export async function addToLibrary(params: {
  sourcePath: string;
  name: string;
  keywords: string[];
}): Promise<AddResult> {
  const { sourcePath, name, keywords } = params;
  if (!existsSync(sourcePath))
    throw new Error(`Source file not found: ${sourcePath}`);

  const dir = ensureLibraryDir();
  const hash = sha256File(sourcePath);

  const result = await changeManifest(dir, (manifest) => {
    // Save Meme may have stored this image converted or compressed.
    const id = findEntry(manifest, hash) ?? hash;
    const existing = manifest.items[id];

    let file: string;
    if (existing && existsSync(join(dir, existing.file))) {
      file = existing.file; // same bytes already present — reuse, don't re-copy
    } else {
      file = uniqueDestName(dir, basename(sourcePath), id);
      copyFileSync(sourcePath, join(dir, file));
    }

    const fullPath = join(dir, file);
    const { w, h } = imageDimensions(fullPath);
    const bytes = statSync(fullPath).size;

    const entry: MemeEntry = {
      ...existing,
      file,
      name,
      keywords,
      w,
      h,
      bytes,
      updatedAt: new Date().toISOString(),
    };
    manifest.items[id] = entry;
    return { id, entry, alreadyExisted: Boolean(existing) };
  });
  await makeThumbnail(
    join(dir, result.entry.file),
    thumbnailPath(getThumbnailDir(), result.id),
  );
  return result;
}

/** Update an existing entry's name/keywords (not the image itself). */
export async function updateMeme(
  id: string,
  fields: { name: string; keywords: string[] },
): Promise<MemeEntry> {
  return changeManifest(ensureLibraryDir(), (manifest) => {
    const existing = manifest.items[id];
    if (!existing) throw new Error("This image is no longer in the library.");

    const entry: MemeEntry = {
      ...existing,
      ...fields,
      updatedAt: new Date().toISOString(),
    };
    manifest.items[id] = entry;
    return entry;
  });
}

/** Record a paste or copy, so recently used memes come first in the grid. */
export async function markUsed(id: string): Promise<void> {
  await changeManifest(ensureLibraryDir(), (manifest) => {
    const existing = manifest.items[id];
    if (!existing) return;
    manifest.items[id] = {
      ...existing,
      lastUsedAt: new Date().toISOString(),
      useCount: (existing.useCount ?? 0) + 1,
    };
  });
}

/**
 * Remove an entry from the library. The backing file is moved to the macOS
 * Trash (recoverable) rather than hard-deleted before the manifest entry is
 * dropped.
 */
export async function deleteMeme(id: string): Promise<void> {
  const dir = ensureLibraryDir();
  await changeManifest(dir, async (manifest) => {
    const existing = manifest.items[id];
    if (!existing) return;

    const filePath = join(dir, existing.file);
    if (existsSync(filePath)) await trash(filePath);
    delete manifest.items[id];
  });
  await rm(thumbnailPath(getThumbnailDir(), id), { force: true });
}

export type ReconcileResult = { removed: number; added: number; total: number };

/**
 * Reconcile the manifest with what's actually on disk:
 *  - prune entries whose backing file was deleted outside the extension, and
 *  - import image files sitting in the folder that aren't tracked yet (named
 *    after the filename, no keywords — edit afterwards to add them).
 * The grid runs it on open, so images added or deleted in Finder show up at
 * once. Each file is checked inside the lock, so an image that Save Meme just
 * restored keeps its entry. Non-destructive to real files; idempotent thanks
 * to hash-keying. Writes only when something changed. A damaged index.json is
 * kept as a backup and replaced.
 */
export async function reconcileLibrary(): Promise<ReconcileResult> {
  const dir = ensureLibraryDir();
  return changeManifest(dir, async (manifest) => {
    let removed = 0;
    for (const [id, entry] of Object.entries(manifest.items)) {
      if (!existsSync(join(dir, entry.file))) {
        delete manifest.items[id];
        removed++;
      }
    }

    const referenced = new Set(
      Object.values(manifest.items).map((entry) => entry.file),
    );
    let added = 0;
    for (const name of readdirSync(dir)) {
      if (
        name === MANIFEST_FILENAME ||
        !isImagePath(name) ||
        referenced.has(name)
      )
        continue;
      const filePath = join(dir, name);
      // A folder named like an image, a broken link, or a file that cannot
      // be read is skipped, so one bad entry cannot stop the others.
      let id: string;
      let bytes: number;
      try {
        const info = statSync(filePath);
        if (!info.isFile()) continue;
        bytes = info.size;
        id = sha256File(filePath);
      } catch {
        continue;
      }
      if (findEntry(manifest, id)) continue; // same bytes already tracked under another name

      // Async, so the lock heartbeat keeps running during a big import.
      const { w, h } = await imageSize(filePath);
      manifest.items[id] = {
        file: name,
        name: nameFromFilename(name),
        keywords: [],
        w,
        h,
        bytes,
        updatedAt: new Date().toISOString(),
      };
      added++;
    }
    return { removed, added, total: Object.keys(manifest.items).length };
  });
}
