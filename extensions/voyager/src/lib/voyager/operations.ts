import { execFile } from "node:child_process";
import type { BigIntStats } from "node:fs";
import { lstat, mkdtemp, rm, rmdir } from "node:fs/promises";
import { constants } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Use Darwin's exclusive rename through the system JavaScript runtime. Paths are passed as arguments.
const exclusiveRename = `
  ObjC.import("Foundation");
  ObjC.bindFunction("renamex_np", ["int", ["char *", "char *", "unsigned int"]]);
  ObjC.bindFunction("__error", ["int *", []]);
  function identity(path) {
    const attributes = $.NSFileManager.defaultManager.attributesOfItemAtPathError(path, null);
    if (attributes.isNil()) return "";
    const device = ObjC.unwrap(attributes.objectForKey($.NSFileSystemNumber).stringValue);
    const inode = ObjC.unwrap(attributes.objectForKey($.NSFileSystemFileNumber).stringValue);
    return device + ":" + inode;
  }
  function run(argv) {
    if (identity(argv[0]) !== argv[3] || identity(argv[2]) !== argv[4]) return "changed";
    const RENAME_EXCL = 4;
    return $.renamex_np(argv[0], argv[1], RENAME_EXCL) === 0 ? 0 : $.__error()[0];
  }
`;

export type FileSelection = { path: string; stat: BigIntStats };

export type EntryOperation = { kind: "copy" | "move"; directory: FileSelection } | { kind: "trash" };

export type OperationOutcome =
  | "done"
  | "target_missing"
  | "destination_exists"
  | "permission_denied"
  | "unconfirmed"
  | "recovery_required"
  | "failed";

export async function observeSelection(path: string): Promise<FileSelection | undefined> {
  if (!isAbsolute(path)) return undefined;
  try {
    const stat = await lstat(path, { bigint: true });
    if (stat.isFile() || stat.isDirectory() || stat.isSymbolicLink()) return { path, stat };
  } catch {
    // Items that Raycast cannot observe remain browsable and cannot be changed from this listing.
  }
  return undefined;
}

async function statIfPresent(path: string): Promise<BigIntStats | undefined> {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function sameItem(expected: BigIntStats, current: BigIntStats | undefined): boolean {
  return (
    !!current &&
    expected.dev === current.dev &&
    expected.ino === current.ino &&
    expected.birthtimeNs === current.birthtimeNs
  );
}

async function currentSelection(selection: FileSelection): Promise<boolean> {
  const current = await statIfPresent(selection.path);
  return (
    !!current &&
    sameItem(selection.stat, current) &&
    selection.stat.mtimeNs === current.mtimeNs &&
    selection.stat.ctimeNs === current.ctimeNs &&
    selection.stat.size === current.size
  );
}

async function renameExclusively(
  source: FileSelection,
  destination: string,
  directory: FileSelection,
): Promise<number | undefined> {
  const result = await run("/usr/bin/osascript", [
    "-l",
    "JavaScript",
    "-e",
    exclusiveRename,
    source.path,
    destination,
    directory.path,
    `${source.stat.dev}:${source.stat.ino}`,
    `${directory.stat.dev}:${directory.stat.ino}`,
  ]).then(
    ({ stdout }) => stdout.trim(),
    () => "",
  );
  if (result === "changed") return constants.errno.ESTALE;
  return /^\d+$/.test(result) ? Number(result) : undefined;
}

async function verifyIdentity(path: string, expected: BigIntStats): Promise<OperationOutcome> {
  try {
    return sameItem(expected, await statIfPresent(path)) ? "done" : "unconfirmed";
  } catch {
    return "unconfirmed";
  }
}

function renameFailure(code: number): OperationOutcome {
  switch (code) {
    case constants.errno.EEXIST:
    case constants.errno.ENOTEMPTY:
      return "destination_exists";
    case constants.errno.EACCES:
    case constants.errno.EPERM:
    case constants.errno.EROFS:
      return "permission_denied";
    case constants.errno.ENOENT:
    case constants.errno.ENOTDIR:
    case constants.errno.ESTALE:
      return "target_missing";
    default:
      return "failed";
  }
}

function operationFailure(error: unknown): OperationOutcome {
  switch ((error as NodeJS.ErrnoException | null)?.code) {
    case "EACCES":
    case "EPERM":
    case "EROFS":
      return "permission_denied";
    case "ENOENT":
    case "ENOTDIR":
      return "target_missing";
    case "EEXIST":
      return "destination_exists";
    default:
      return "failed";
  }
}

async function copySelection(
  source: FileSelection,
  directory: FileSelection,
  destination: string,
): Promise<OperationOutcome> {
  const staging = await mkdtemp(join(directory.path, ".voyager-copy-"));
  const stagingStat = await lstat(staging, { bigint: true });
  try {
    const copy = join(staging, basename(source.path));
    if (!(await currentSelection(source))) return "target_missing";
    await run("/bin/cp", ["-cRpP", source.path, copy]);
    const staged = await lstat(copy, { bigint: true });
    if (!(await currentSelection(source)) || !sameItem(directory.stat, await statIfPresent(directory.path))) {
      return "target_missing";
    }
    const code = await renameExclusively({ path: copy, stat: staged }, destination, directory);
    if (code === undefined) return "unconfirmed";
    if (code !== 0) return renameFailure(code);
    return await verifyIdentity(destination, staged);
  } finally {
    // The staging folder is private and only contains files created by this operation.
    try {
      if (sameItem(stagingStat, await statIfPresent(staging))) await rm(staging, { recursive: true, force: true });
    } catch {
      // A cleanup error does not change the operation's result.
    }
  }
}

async function restoreStagedSelection(
  staged: FileSelection,
  originalPath: string,
  parent: FileSelection,
  failure: OperationOutcome,
): Promise<OperationOutcome> {
  try {
    const current = await statIfPresent(staged.path);
    if (!current) return "unconfirmed";
    if (!sameItem(staged.stat, current)) return "recovery_required";
    const restored = await renameExclusively(staged, originalPath, parent);
    if (restored === 0 || restored === undefined) {
      if ((await verifyIdentity(originalPath, staged.stat)) === "done") return failure;
      if (!(await statIfPresent(staged.path))) return "unconfirmed";
    }
  } catch {
    // Preserve any data still in the recovery directory if rollback cannot be confirmed.
  }
  return "recovery_required";
}

async function trashSelection(
  source: FileSelection,
  trash: (path: string) => Promise<void>,
): Promise<OperationOutcome> {
  const parent = await observeSelection(dirname(source.path));
  if (!parent?.stat.isDirectory()) return "target_missing";

  const staging = await mkdtemp(join(parent.path, "Voyager Recovery "));
  const stagingStat = await lstat(staging, { bigint: true });
  const stagedPath = join(staging, basename(source.path));
  try {
    if (!(await currentSelection(source)) || !sameItem(parent.stat, await statIfPresent(parent.path))) {
      return "target_missing";
    }
    const moved = await renameExclusively(source, stagedPath, { path: staging, stat: stagingStat });
    if (moved !== undefined && moved !== 0) return renameFailure(moved);

    const stagedStat = await statIfPresent(stagedPath).catch(() => null);
    if (stagedStat === null) return "recovery_required";
    if (!stagedStat) return "unconfirmed";
    const staged = { path: stagedPath, stat: stagedStat };
    if (
      !sameItem(source.stat, stagedStat) ||
      source.stat.mtimeNs !== stagedStat.mtimeNs ||
      source.stat.size !== stagedStat.size
    ) {
      return await restoreStagedSelection(staged, source.path, parent, "target_missing");
    }

    let failure: OperationOutcome = "unconfirmed";
    try {
      await trash(staged.path);
      if (!(await statIfPresent(staged.path))) return "done";
    } catch (error) {
      failure = operationFailure(error);
    }
    return await restoreStagedSelection(staged, source.path, parent, failure);
  } finally {
    try {
      // An unsuccessful rollback leaves a visible recovery folder, never a deleted item.
      if (sameItem(stagingStat, await statIfPresent(staging))) await rmdir(staging);
    } catch {
      // Keep any remaining item available for recovery.
    }
  }
}

export async function runEntryOperation(
  source: FileSelection,
  operation: EntryOperation,
  trash: (path: string) => Promise<void>,
): Promise<OperationOutcome> {
  try {
    if (!basename(source.path) || !(await currentSelection(source))) return "target_missing";
    if (operation.kind === "trash") return await trashSelection(source, trash);

    const { directory } = operation;
    if (!directory.stat.isDirectory() || !sameItem(directory.stat, await statIfPresent(directory.path))) {
      return "target_missing";
    }
    const destination = join(directory.path, basename(source.path));
    if (await statIfPresent(destination)) return "destination_exists";
    if (operation.kind === "copy") return await copySelection(source, directory, destination);

    if (!(await currentSelection(source))) return "target_missing";
    const code = await renameExclusively(source, destination, directory);
    if (code === undefined) return "unconfirmed";
    if (code === 0) return await verifyIdentity(destination, source.stat);
    if (code !== constants.errno.EXDEV) return renameFailure(code);

    // A cross-volume move publishes the copy first and keeps the original recoverable in Trash.
    const result = await copySelection(source, directory, destination);
    if (result !== "done") return result;
    try {
      const removed = await trashSelection(source, trash);
      return removed === "done" || removed === "recovery_required" ? removed : "unconfirmed";
    } catch {
      return "unconfirmed";
    }
  } catch (error) {
    return operationFailure(error);
  }
}
