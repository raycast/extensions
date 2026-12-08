/**
 * "Read/search the library" half of the extension — deliberately kept separate
 * from the platform-specific insert step (see insert.ts). Resolves the
 * configurable library folder, ensures it exists, and lists memes in memory.
 *
 * Search itself is not done here: the Grid's built-in fuzzy `filtering` matches
 * across each item's title + keywords, which is plenty for tens to low hundreds
 * of images. We just hand it the in-memory list.
 */
import { environment, getPreferenceValues } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";
import { existsSync, mkdirSync } from "fs";
import { Meme } from "./types";
import { loadManifest, MANIFEST_FILENAME, thumbnailPath } from "./store";

/** Resolve the library folder from preferences, expanding a leading `~`. */
export function getLibraryDir(): string {
  const { libraryPath } = getPreferenceValues<Preferences>();
  const raw = libraryPath?.trim() || join(homedir(), "Pictures", "MemeStash");
  return raw.startsWith("~") ? join(homedir(), raw.slice(1)) : raw;
}

/** Resolve the library folder, creating it (recursively) if missing. */
export function ensureLibraryDir(): string {
  const dir = getLibraryDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function getManifestPath(): string {
  return join(getLibraryDir(), MANIFEST_FILENAME);
}

/** Grid thumbnails live in the extension's support folder, not in the library. */
export function getThumbnailDir(): string {
  return join(environment.supportPath, "thumbnails");
}

/**
 * Load the library in a single pass, partitioning entries by whether their
 * backing file still exists on disk. Pure read (no writes): it reports the
 * stale ids rather than deleting them, so the caller can decide to prune (see
 * pruneEntries in ingest.ts). Recently used memes come first, then the newest.
 *
 * The `existsSync` checks here are the only filesystem stats needed for both
 * listing AND pruning — pruning reuses these results, adding no extra stat cost.
 */
export function loadLibrary(): { memes: Meme[]; missingIds: string[] } {
  const dir = ensureLibraryDir();
  const thumbnails = getThumbnailDir();
  const manifest = loadManifest(getManifestPath());

  const memes: Meme[] = [];
  const missingIds: string[] = [];
  for (const [id, entry] of Object.entries(manifest.items)) {
    const path = join(dir, entry.file);
    if (!existsSync(path)) {
      missingIds.push(id);
      continue;
    }
    const thumbnail = thumbnailPath(thumbnails, id);
    memes.push({
      ...entry,
      id,
      path,
      thumbnail: existsSync(thumbnail) ? thumbnail : undefined,
    });
  }

  const lastTouched = (meme: Meme) =>
    meme.lastUsedAt && meme.lastUsedAt > meme.updatedAt
      ? meme.lastUsedAt
      : meme.updatedAt;
  memes.sort((a, b) => lastTouched(b).localeCompare(lastTouched(a)));
  return { memes, missingIds };
}
