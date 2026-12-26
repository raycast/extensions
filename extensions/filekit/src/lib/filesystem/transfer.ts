import { constants as fsConstants } from "node:fs";
import {
  copyFile,
  cp,
  lstat,
  mkdir,
  open,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  rmdir,
  symlink,
  unlink,
} from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { errnoCode, FileKitError } from "../errors";
import { nameKey, splitName } from "./names";
import { hashFile, treeDigest } from "./stat";
import { type ConflictHandlers, type CreateResult, createExclusive } from "./create";

export interface TransferDeps {
  rename: (from: string, to: string) => Promise<void>;
}

const defaultDeps: TransferDeps = { rename };

/** An error from inside a transfer that must not be mistaken for a name conflict. */
function shield(error: unknown): unknown {
  if (errnoCode(error) === "EEXIST") {
    const wrapped = new Error(`Unexpected existing item: ${(error as Error).message}`);
    (wrapped as { code?: string }).code = "ECOPYCONFLICT";
    return wrapped;
  }
  return error;
}

async function makePlaceholder(path: string, isDirectory: boolean): Promise<void> {
  if (isDirectory) {
    await mkdir(path);
  } else {
    await (await open(path, "wx")).close();
  }
}

/** Removes our own placeholder, but only while it is still empty. */
async function dropPlaceholder(path: string, isDirectory: boolean): Promise<void> {
  try {
    if (isDirectory) {
      await rmdir(path);
    } else if ((await lstat(path)).size === 0) {
      await unlink(path);
    }
  } catch {
    // leave it; never remove something that isn't ours
  }
}

/** Copies `source` onto our placeholder at `target` and checks the copy matches. */
async function copyVerified(source: string, target: string, kind: "file" | "dir" | "link"): Promise<void> {
  if (kind === "link") {
    const linkTarget = await readlink(source);
    await unlink(target);
    await symlink(linkTarget, target);
    return;
  }
  if (kind === "file") {
    await copyFile(source, target);
    const [a, b] = await Promise.all([hashFile(source), hashFile(target)]);
    if (a !== b) {
      throw new Error(`The copy of ${basename(source)} doesn't match the original`);
    }
    return;
  }
  for (const entry of await readdir(source)) {
    await cp(join(source, entry), join(target, entry), {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    });
  }
  const [a, b] = await Promise.all([
    treeDigest(source, { mtimes: false, limit: Number.MAX_SAFE_INTEGER }),
    treeDigest(target, { mtimes: false, limit: Number.MAX_SAFE_INTEGER }),
  ]);
  if (a !== b) {
    throw new Error(`The copy of ${basename(source)} doesn't match the original`);
  }
}

/**
 * Moves `source` to exactly `target` without ever replacing anything. The target is first
 * claimed with an exclusive placeholder (EEXIST if taken), then the source is renamed onto
 * the placeholder. Across volumes it copies, verifies, and only then removes the source.
 */
export async function renameNoReplace(
  source: string,
  target: string,
  deps: TransferDeps = defaultDeps,
): Promise<"renamed" | "copied"> {
  const info = await lstat(source);
  const kind = info.isDirectory() ? "dir" : info.isSymbolicLink() ? "link" : "file";
  await makePlaceholder(target, kind === "dir");
  try {
    await deps.rename(source, target);
    return "renamed";
  } catch (error) {
    if (errnoCode(error) !== "EXDEV") {
      await dropPlaceholder(target, kind === "dir");
      throw shield(error);
    }
  }
  try {
    await copyVerified(source, target, kind);
  } catch (error) {
    await rm(target, { recursive: true, force: true }).catch(() => undefined);
    throw shield(error);
  }
  await rm(source, { recursive: true, force: true });
  return "copied";
}

async function sameItem(a: string, b: string): Promise<boolean> {
  try {
    const [x, y] = await Promise.all([lstat(a), lstat(b)]);
    return x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/**
 * Renames `from` to `to`, including case-only renames (a.txt → A.txt) on case-insensitive
 * volumes, which go through a temporary name. Fails with EEXIST if `to` is another item.
 */
export async function renameSafely(from: string, to: string, deps: TransferDeps = defaultDeps): Promise<void> {
  if (from === to) {
    return;
  }
  if (dirname(from) === dirname(to) && nameKey(from) === nameKey(to) && (await sameItem(from, to))) {
    const temp = join(dirname(from), `.filekit-${randomUUID()}`);
    await renameNoReplace(from, temp, deps);
    try {
      await renameNoReplace(temp, to, deps);
    } catch (error) {
      await renameNoReplace(temp, from, deps).catch(() => undefined);
      throw error;
    }
    return;
  }
  await renameNoReplace(from, to, deps);
}

export function isSameOrInside(child: string, parent: string): boolean {
  const c = resolve(child);
  const p = resolve(parent);
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
}

/** Rejects moving or copying a folder into itself or one of its own subfolders (following symlinks). */
export async function assertNotIntoItself(source: string, destDir: string): Promise<void> {
  const [src, dest] = await Promise.all([
    realpath(source).catch(() => resolve(source)),
    realpath(destDir).catch(() => resolve(destDir)),
  ]);
  if (isSameOrInside(dest, src)) {
    throw new FileKitError("invalid-destination", `Can't put ${basename(source)} inside itself`);
  }
}

/** Moves `source` into `destDir`, following the conflict policy. */
export async function moveInto(
  source: string,
  destDir: string,
  handlers: ConflictHandlers,
  deps: TransferDeps = defaultDeps,
  name: string = basename(source),
): Promise<CreateResult> {
  const info = await lstat(source);
  await assertNotIntoItself(source, destDir);
  return createExclusive(
    destDir,
    name,
    (path) => renameNoReplace(source, path, deps).then(() => undefined),
    handlers,
    info.isDirectory(),
  );
}

/** Copies `source` into `destDir` (verbatim symlinks, preserved timestamps), following the conflict policy. */
export async function copyInto(
  source: string,
  destDir: string,
  handlers: ConflictHandlers,
  name: string = basename(source),
): Promise<CreateResult> {
  const info = await lstat(source);
  await assertNotIntoItself(source, destDir);
  const kind = info.isDirectory() ? "dir" : info.isSymbolicLink() ? "link" : "file";
  const reserve = async (path: string) => {
    if (kind === "file") {
      await copyFile(source, path, fsConstants.COPYFILE_EXCL);
      return;
    }
    await makePlaceholder(path, kind === "dir");
    try {
      await copyVerified(source, path, kind);
    } catch (error) {
      await rm(path, { recursive: true, force: true }).catch(() => undefined);
      throw shield(error);
    }
  };
  return createExclusive(destDir, name, reserve, handlers, kind === "dir");
}

/** Finder-style duplicate name: "photo.png" → "photo copy.png", folders "pack" → "pack copy". */
export function duplicateName(name: string, isDirectory: boolean): string {
  if (isDirectory) {
    return `${name} copy`;
  }
  const { base, ext } = splitName(name);
  return `${base} copy${ext}`;
}

export async function duplicate(source: string, handlers: ConflictHandlers): Promise<CreateResult> {
  const info = await lstat(source);
  // Duplicates never replace or ask: they always get a free name.
  return copyInto(
    source,
    dirname(source),
    { ...handlers, policy: "keep-both" },
    duplicateName(basename(source), info.isDirectory()),
  );
}

/**
 * Moves a finished temp file (written next to the destination) to a free name in `dir`.
 * Used for archives and conversions so a half-written output never appears under its real name.
 */
export async function publishTemp(
  tempPath: string,
  dir: string,
  name: string,
  handlers: ConflictHandlers,
  isDirectory = false,
): Promise<CreateResult> {
  try {
    const result = await createExclusive(
      dir,
      name,
      (path) => renameNoReplace(tempPath, path).then(() => undefined),
      handlers,
      isDirectory,
    );
    if (result.status === "skipped") {
      await rm(tempPath, { recursive: true, force: true });
    }
    return result;
  } catch (error) {
    await rm(tempPath, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Lets a tool write a new file or folder at a hidden temp path, then publishes it under a free name.
 * If the tool fails, its partial output is removed. Folders are created first, empty, for the tool.
 */
export async function produceViaTemp(
  dir: string,
  name: string,
  write: (tempPath: string) => Promise<void>,
  handlers: ConflictHandlers,
  isDirectory = false,
): Promise<CreateResult> {
  const { ext } = splitName(name);
  const temp = tempPathIn(dir, isDirectory ? "" : ext);
  if (isDirectory) await mkdir(temp);
  try {
    await write(temp);
  } catch (error) {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return publishTemp(temp, dir, name, handlers, isDirectory);
}

/** produceViaTemp for several files written by one tool run. Outputs are published in order. */
export async function produceManyViaTemp(
  outputs: { dir: string; name: string }[],
  write: (tempPaths: string[]) => Promise<void>,
  handlers: ConflictHandlers,
): Promise<CreateResult[]> {
  const temps = outputs.map((o) => tempPathIn(o.dir, splitName(o.name).ext));
  try {
    await write(temps);
  } catch (error) {
    await Promise.all(temps.map((t) => rm(t, { recursive: true, force: true }).catch(() => undefined)));
    throw error;
  }
  const results: CreateResult[] = [];
  for (const [i, o] of outputs.entries()) {
    try {
      results.push(await publishTemp(temps[i], o.dir, o.name, handlers));
    } catch (error) {
      await Promise.all(temps.slice(i + 1).map((t) => rm(t, { force: true }).catch(() => undefined)));
      throw error;
    }
  }
  return results;
}

export function tempPathIn(dir: string, ext = ""): string {
  return join(dir, `.filekit-${randomUUID()}${ext}`);
}
