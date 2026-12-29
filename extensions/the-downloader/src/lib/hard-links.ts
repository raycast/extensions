import fs from "node:fs";

/**
 * What `link` fails with on a volume that has no hard links (FAT, exFAT, some network shares). On Windows such a volume
 * answers with "incorrect function", which Node passes on as `EISDIR`.
 */
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "ENOSYS", "EOPNOTSUPP", "EXDEV", "EINVAL", "EISDIR"]);

/** Whether a failed `link` only says that the volume has no hard links: `moveWithoutLink` does instead. */
export function lacksHardLinks(error: unknown): boolean {
  return NO_HARD_LINKS.has((error as NodeJS.ErrnoException | undefined)?.code ?? "");
}

/**
 * Move `from` to `to` on a volume without hard links; false when something has that name. The name is taken first, by
 * an empty file made only where there is none, and `from` replaces that: a rename alone would also replace a file made
 * there a moment before.
 */
export function moveWithoutLink(from: string, to: string): boolean {
  if (fs.existsSync(to)) return false;
  try {
    fs.closeSync(fs.openSync(to, "wx"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
  try {
    fs.renameSync(from, to);
    return true;
  } catch (error) {
    fs.rmSync(to, { force: true });
    throw error;
  }
}
