import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { copyFile, cp, link, lstat, mkdtemp, realpath, rename, rm, rmdir, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { promisify } from "node:util";

async function exists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function moveDownload(source: string, folder: string) {
  const destination = await realpath(folder);
  if (!(await stat(destination)).isDirectory()) throw new Error("Select a folder");
  const target = join(destination, basename(source));
  const info = await lstat(source);
  if ((await realpath(dirname(source))) === destination) throw new Error("Already in this folder");
  if (await exists(target)) throw new Error("An item with this name already exists");
  if (info.isDirectory()) {
    const path = relative(await realpath(source), destination);
    if (!path || (!isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep)))
      throw new Error("Cannot move a folder inside itself");
  }
  if (process.platform === "darwin") {
    // Keep Finder metadata and refuse to overwrite even if a new file appears during the move.
    await promisify(execFile)("/bin/mv", ["-n", source, destination]);
    if (await exists(source)) throw new Error("Destination already exists");
  } else if (info.isDirectory() || info.isSymbolicLink()) {
    try {
      await rename(source, target);
    } catch (error) {
      if (!info.isDirectory() || (error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
      await moveAcrossVolumes(source, target);
    }
  } else {
    // Windows rename can replace a destination. Create the new name exclusively instead.
    try {
      await link(source, target);
    } catch (error) {
      if (!["EXDEV", "EPERM", "ENOTSUP"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      await copyFile(source, target, constants.COPYFILE_EXCL);
    }
    await unlink(source);
  }
}

// Stage on the destination drive so a failed copy leaves the original folder intact.
async function moveAcrossVolumes(source: string, target: string) {
  const staging = await mkdtemp(join(dirname(target), ".move-"));
  const copy = join(staging, "contents");
  const directories: string[] = [];
  const originals = new Map<string, { size: number; mtimeMs: number; ino: number }>();
  try {
    await cp(source, copy, {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
      filter: async (path) => {
        const entry = await lstat(path);
        if (entry.isDirectory()) directories.push(path);
        else originals.set(path, entry);
        return true;
      },
    });
    if (await exists(target)) throw new Error("An item with this name already exists");
    await rename(copy, target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  // Never recursively delete the source. New or edited files must survive the copy.
  for (const [path, before] of originals) {
    const after = await lstat(path);
    if (before.ino !== after.ino || before.size !== after.size || before.mtimeMs !== after.mtimeMs)
      throw new Error("Folder copied, but the source changed. Check both folders.");
  }
  for (const path of originals.keys()) await unlink(path);
  for (const directory of directories.reverse()) await rmdir(directory);
}
