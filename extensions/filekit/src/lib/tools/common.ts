import { homedir, tmpdir } from "node:os";
import { realpathSync } from "node:fs";
import { FileKitError } from "../errors";
import { safeFolder } from "../intelligence/plan";

/** A folder the AI may look at: inside your home folder or a connected drive. "~" is expanded. */
export function toolFolder(path: string | undefined): string {
  // Tests work in the temporary folder; Raycast never sets VITEST.
  const roots = process.env.VITEST
    ? [homedir(), "/Volumes", tmpdir(), realpathSync(tmpdir())]
    : [homedir(), "/Volumes"];
  const folder = safeFolder(path?.trim() || "~", roots);
  if (!folder)
    throw new FileKitError(
      "not-supported",
      `FileKit tools only work in your home folder and connected drives, not ${path}`,
    );
  return folder;
}

export const MB = 1024 * 1024;

/** Keeps answers small enough for a model: sizes in MB, at most `n` items. */
export const mb = (bytes: number) => Math.round((bytes / MB) * 10) / 10;
