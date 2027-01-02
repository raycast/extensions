import { lstat, mkdir, readdir, readlink, rm, rmdir, statfs, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { FileKitError } from "../errors";
import type { ConflictHandlers, CreateResult } from "../filesystem/create";
import { IGNORABLE_NAMES } from "../filesystem/stat";
import { isSameOrInside, moveInto, publishTemp, tempPathIn } from "../filesystem/transfer";
import { runFile } from "../shell/run";
import { type ArchiveEntry, type ArchiveLimits, checkEntries, DEFAULT_LIMITS, formatBytes } from "./entries";
import { archiveKind, parseTarListing } from "./tar";
import { listZip, ZipFormatError } from "./zip";

const DITTO = "/usr/bin/ditto";
const ZIP = "/usr/bin/zip";
const TAR = "/usr/bin/tar";
const LONG_TIMEOUT = 60 * 60 * 1000;

export interface ToolOptions {
  signal?: AbortSignal;
  /** Archive name (with or without .zip). Defaults to the item's name, or "Archive.zip". */
  name?: string;
}

/** Zips the items into their shared folder. One item keeps its name; several become "Archive.zip". */
export async function compressItems(
  paths: string[],
  handlers: ConflictHandlers,
  options: ToolOptions = {},
): Promise<CreateResult> {
  const parent = dirname(paths[0]);
  if (paths.some((p) => dirname(p) !== parent)) {
    throw new FileKitError("not-supported", "Select items from a single folder to zip them together");
  }
  const requested = options.name?.trim();
  const name = requested
    ? /\.zip$/i.test(requested)
      ? requested
      : `${requested}.zip`
    : paths.length === 1
      ? `${basename(paths[0])}.zip`
      : "Archive.zip";
  const temp = tempPathIn(parent, ".zip");
  try {
    if (paths.length === 1) {
      await runFile(DITTO, ["-c", "-k", "--sequesterRsrc", "--keepParent", paths[0], temp], {
        timeoutMs: LONG_TIMEOUT,
        signal: options.signal,
      });
    } else {
      // "./" keeps names that start with "-" from being read as options; zip strips it.
      await runFile(ZIP, ["-r", "-y", "-q", "-X", temp, ...paths.map((p) => `./${basename(p)}`), "-x", "*.DS_Store"], {
        cwd: parent,
        timeoutMs: LONG_TIMEOUT,
        signal: options.signal,
      });
    }
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
  return publishTemp(temp, parent, name, handlers);
}

export async function listArchive(path: string, options: ToolOptions = {}): Promise<ArchiveEntry[]> {
  const kind = archiveKind(basename(path));
  if (!kind) {
    throw new FileKitError("not-supported", `${basename(path)} isn't a zip or tar archive`);
  }
  if (kind.kind === "zip") {
    try {
      return await listZip(path);
    } catch (error) {
      if (error instanceof ZipFormatError) {
        throw new FileKitError("unsafe-archive", `${basename(path)}: ${error.message}`);
      }
      throw error;
    }
  }
  const [names, verbose] = await Promise.all([
    runFile(TAR, ["-tf", path], { timeoutMs: LONG_TIMEOUT, signal: options.signal, maxBuffer: 256 * 1024 * 1024 }),
    runFile(TAR, ["-tvf", path], { timeoutMs: LONG_TIMEOUT, signal: options.signal, maxBuffer: 256 * 1024 * 1024 }),
  ]);
  return parseTarListing(names.stdout, verbose.stdout);
}

/** Removes symlinks inside `root` that point outside it (or anywhere absolute). Returns how many. */
export async function removeEscapingLinks(root: string): Promise<number> {
  let removed = 0;
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        const target = await readlink(full);
        if (isAbsolute(target) || !isSameOrInside(resolve(dir, target), root)) {
          await unlink(full);
          removed += 1;
        }
      } else if (entry.isDirectory()) {
        await walk(full);
      }
    }
  };
  await walk(root);
  return removed;
}

export interface ExtractResult {
  path: string;
  removedLinks: number;
  entries: number;
}

/**
 * Extracts an archive safely: the listing is checked first, the contents always go into a new
 * folder, and symlinks that escape it are removed afterwards. When the archive holds a single
 * top-level folder, that folder replaces the wrapper so you don't get "name/name".
 */
export async function extractArchive(
  archive: string,
  handlers: ConflictHandlers,
  limits: ArchiveLimits = DEFAULT_LIMITS,
  options: ToolOptions = {},
): Promise<ExtractResult> {
  const kind = archiveKind(basename(archive));
  if (!kind) {
    throw new FileKitError("not-supported", `${basename(archive)} isn't a zip or tar archive`);
  }
  const entries = await listArchive(archive, options);
  const check = checkEntries(entries, limits);
  if (!check.ok) {
    throw new FileKitError("unsafe-archive", `Didn't extract ${basename(archive)}`, check.reason);
  }
  const parent = dirname(archive);
  const fs = await statfs(parent);
  const free = Number(fs.bavail) * Number(fs.bsize);
  if (check.totalBytes > free * 0.95) {
    throw new FileKitError(
      "too-large",
      `Not enough space to extract ${basename(archive)}`,
      `It needs ${formatBytes(check.totalBytes)}.`,
    );
  }

  // Extract into a hidden folder first, so a half-extracted archive never shows up under a real name.
  const newFolder: ConflictHandlers = { ...handlers, policy: "keep-both" };
  const staging = tempPathIn(parent);
  await mkdir(staging);
  try {
    if (kind.kind === "zip") {
      await runFile(DITTO, ["-x", "-k", archive, staging], { timeoutMs: LONG_TIMEOUT, signal: options.signal });
    } else {
      await runFile(TAR, ["-x", "-f", archive, "-C", staging, "--no-same-owner"], {
        timeoutMs: LONG_TIMEOUT,
        signal: options.signal,
      });
    }
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }

  let finalPath: string;
  let removedLinks: number;
  try {
    removedLinks = await removeEscapingLinks(staging);
    for (const leftover of await readdir(staging)) {
      if (IGNORABLE_NAMES.has(leftover) || leftover === "__MACOSX") {
        await rm(join(staging, leftover), { recursive: true, force: true });
      }
    }
    const children = await readdir(staging);
    if (children.length === 1 && (await lstat(join(staging, children[0]))).isDirectory()) {
      // A single top-level folder becomes the result, so you don't get "name/name".
      finalPath = (await moveInto(join(staging, children[0]), parent, newFolder)).path;
      await rmdir(staging);
    } else {
      finalPath = (await publishTemp(staging, parent, kind.base || "Archive", newFolder, true)).path;
    }
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return { path: finalPath, removedLinks, entries: check.entries };
}
