import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { formatBytes } from "./format.js";

export function spaceIssue(available: number, estimate?: number): string | undefined {
  if (available === 0) return "The drive is full. Free up space or choose another folder.";
  if (available > 0 && estimate && estimate > available) {
    return `About ${formatBytes(estimate)} needed, ${formatBytes(available)} available. Choose a lower quality or another folder.`;
  }
  return undefined;
}

export async function destinationIssue(
  folder: string,
  estimate?: number,
  allowNew = false,
): Promise<string | undefined> {
  if (!folder || !path.isAbsolute(folder)) return "Choose a download folder first.";
  let target = folder;
  try {
    while (true) {
      try {
        if (!(await fs.stat(target)).isDirectory()) return "The destination is not a folder. Choose another folder.";
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        const parent = path.dirname(target);
        if (!allowNew || parent === target) return "Folder not found. Reconnect the drive or choose another folder.";
        target = parent;
      }
    }
    await fs.access(target, fs.constants.W_OK | fs.constants.X_OK);
  } catch {
    return "Can't write to this folder. Check permissions or choose another folder.";
  }
  const disk = await fs.statfs(target).catch(() => undefined);
  const issue = disk && disk.blocks > 0 ? spaceIssue(disk.bavail * disk.bsize, estimate) : undefined;
  if (issue || process.platform !== "win32") return issue;
  const probe = path.join(target, `.downloader-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(probe, "wx");
    try {
      await handle.close();
    } finally {
      await fs.unlink(probe);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOSPC") return spaceIssue(0);
    return "Can't create or remove a file here. Check permissions or choose another folder.";
  }
  return undefined;
}

/**
 * Bytes free for a new file in `folder` (or the nearest folder above it that exists), or undefined when that can't be
 * told. `destinationIssue` says whether the folder can be used at all.
 */
export async function freeBytes(folder: string): Promise<number | undefined> {
  let target = folder;
  for (;;) {
    const disk = await fs
      .statfs(target)
      .catch((error: NodeJS.ErrnoException) => (error.code === "ENOENT" ? null : undefined));
    if (disk) return disk.blocks > 0 ? disk.bavail * disk.bsize : undefined;
    const parent = path.dirname(target);
    if (disk === undefined || parent === target) return undefined;
    target = parent;
  }
}

export async function requireDestination(folder: string, estimate?: number, allowNew = false) {
  const issue = await destinationIssue(folder, estimate, allowNew);
  if (issue) throw new Error(`${issue} Check the destination in The Downloader's preferences.`);
}
