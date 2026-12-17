/**
 * Data model for the MemeStash library.
 *
 * The library is one folder of image files plus a single `index.json` manifest,
 * which is the single source of truth. Entries are keyed by a stable sha256
 * content hash (NOT by filename) so the same image is recognised even if its
 * filename changes, and so a future iOS keyboard can share the exact same IDs.
 *
 * Everything here is platform-neutral and portable on purpose: `file` is a
 * basename (not an absolute path), so the whole folder can move into iCloud
 * Drive without rewriting the manifest.
 *
 * This file holds types only, so plain Node can load modules that import it
 * (the tests run store.ts without a build step).
 */

export type MemeEntry = {
  /** Basename of the image file, relative to the library folder. Keeps the folder portable. */
  file: string;
  name: string;
  keywords: string[];
  /** Pixel width. */
  w: number;
  /** Pixel height. */
  h: number;
  /** File size in bytes. */
  bytes: number;
  /** ISO 8601 (UTC) timestamp of the last add/update. */
  updatedAt: string;
  /**
   * sha256 of the bytes before Save Meme converted (MP4 → GIF) or compressed
   * them. Saving the same original again then finds this entry. Optional, so
   * manifests written by earlier versions stay valid.
   */
  sourceHash?: string;
  /** ISO 8601 (UTC) timestamp of the last paste or copy. Optional. */
  lastUsedAt?: string;
  /** How often the meme was pasted or copied. Optional. */
  useCount?: number;
};

export type Manifest = {
  /** Schema version — a migration hook for future portability/iOS changes. */
  version: number;
  /** Keyed by sha256 hex of the file's bytes. */
  items: Record<string, MemeEntry>;
};

/** A manifest entry joined with its resolved absolute path and hash id, for UI use. */
export type Meme = MemeEntry & {
  id: string;
  path: string;
  /** A small static PNG for the grid. Raycast decodes every frame of a GIF thumbnail, so big GIFs load slowly. */
  thumbnail?: string;
};
