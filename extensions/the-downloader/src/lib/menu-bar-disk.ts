import fs from "node:fs";
import path from "node:path";
import { SETTLED_FILE } from "./jobs/files.js";

// The one look at the disk Menu Bar Downloads makes before anything else, kept out of its pure model.

/** The batch folders' prefix in the jobs root (see batch-notify.ts); their `notified` mark says they were told. */
const BATCH_PREFIX = "batch-";

/**
 * True when the jobs folder holds nothing to show and nothing to settle: every job folder in it is settled, and every
 * batch has had its notification. A background run then renders at once and does nothing else, which is what it does
 * every ten seconds while nothing downloads. Anything it cannot tell (a folder that cannot be read, a job folder
 * still being made) is something to look at.
 */
export function nothingOnDisk(root: string): boolean {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
  return entries.every((e) => {
    if (!e.isDirectory()) return true;
    const dir = path.join(root, e.name);
    return fs.existsSync(path.join(dir, e.name.startsWith(BATCH_PREFIX) ? "notified" : SETTLED_FILE));
  });
}
