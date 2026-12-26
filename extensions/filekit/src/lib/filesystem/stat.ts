import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { errnoCode } from "../errors";

export const HASH_LIMIT_BYTES = 1024 * 1024;
export const TREE_ENTRY_LIMIT = 10_000;

/** Files Finder drops into folders by itself. They never count as a change. */
export const IGNORABLE_NAMES = new Set([".DS_Store"]);

export interface Fingerprint {
  size: number;
  mtimeMs: number;
  ino: number;
  dev: number;
  isDirectory: boolean;
  sha256?: string;
  /** For folders: digest of every entry's path, type, size and file mtime. Absent when too large. */
  tree?: string;
  /** A tree digest was wanted but the folder had too many entries to check. */
  treeSkipped?: boolean;
}

export interface TreeOptions {
  /** Include file modification times (for change detection). Leave off to compare copies. */
  mtimes: boolean;
  limit?: number;
}

/** Digest of a folder's contents, or undefined if it has more than `limit` entries. */
export async function treeDigest(root: string, options: TreeOptions): Promise<string | undefined> {
  const limit = options.limit ?? TREE_ENTRY_LIMIT;
  const hash = createHash("sha256");
  let count = 0;
  const walk = async (dir: string, rel: string): Promise<boolean> => {
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const entry of entries) {
      if (IGNORABLE_NAMES.has(entry.name)) {
        continue;
      }
      count += 1;
      if (count > limit) {
        return false;
      }
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      const full = join(dir, entry.name);
      const info = await lstat(full);
      const type = info.isDirectory() ? "d" : info.isSymbolicLink() ? "l" : "f";
      hash.update(
        `${type}\0${relPath}\0${type === "d" ? 0 : info.size}\0${options.mtimes && type === "f" ? info.mtimeMs : 0}\n`,
      );
      if (type === "d" && !(await walk(full, relPath))) {
        return false;
      }
    }
    return true;
  };
  return (await walk(root, "")) ? hash.digest("hex") : undefined;
}

export async function hashFile(path: string, algorithm = "sha256", signal?: AbortSignal): Promise<string> {
  const hash = createHash(algorithm);
  const stream = createReadStream(path, { signal });
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

export interface FingerprintOptions {
  /** Compute a tree digest for folders (copies, extractions, moves). */
  tree?: boolean;
}

export async function fingerprint(path: string, options: FingerprintOptions = {}): Promise<Fingerprint | undefined> {
  let info;
  try {
    info = await lstat(path);
  } catch (error) {
    if (errnoCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  const result: Fingerprint = {
    size: info.size,
    mtimeMs: info.mtimeMs,
    ino: info.ino,
    dev: info.dev,
    isDirectory: info.isDirectory(),
  };
  if (info.isFile() && info.size <= HASH_LIMIT_BYTES) {
    result.sha256 = createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
  }
  if (info.isDirectory() && options.tree) {
    const tree = await treeDigest(path, { mtimes: true });
    if (tree) {
      result.tree = tree;
    } else {
      result.treeSkipped = true;
    }
  }
  return result;
}

/** "unchecked": a folder too large to check when it was recorded, so changes inside can't be ruled out. */
export type FingerprintDiff = "same" | "missing" | "replaced" | "modified" | "unchecked";

export async function compareWithDisk(path: string, expected: Fingerprint): Promise<FingerprintDiff> {
  const actual = await fingerprint(path, { tree: expected.tree !== undefined || expected.treeSkipped === true });
  return compareFingerprint(expected, actual);
}

export function compareFingerprint(expected: Fingerprint, actual: Fingerprint | undefined): FingerprintDiff {
  if (!actual) {
    return "missing";
  }
  if (actual.ino !== expected.ino || actual.dev !== expected.dev || actual.isDirectory !== expected.isDirectory) {
    return "replaced";
  }
  if (expected.isDirectory) {
    if (expected.treeSkipped) return "unchecked";
    return expected.tree === undefined || expected.tree === actual.tree ? "same" : "modified";
  }
  if (actual.size !== expected.size || actual.mtimeMs !== expected.mtimeMs || actual.sha256 !== expected.sha256) {
    return "modified";
  }
  return "same";
}
