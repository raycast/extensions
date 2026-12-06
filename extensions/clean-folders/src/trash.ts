import { trash } from "@raycast/api";
import { execFile as execFileCallback } from "node:child_process";
import { lstat } from "node:fs/promises";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);
const FINDER_TRASH_CHUNK_SIZE = 100;

const FINDER_TRASH_SCRIPT = `
on run argv
  repeat with filePath in argv
    set targetItem to POSIX file (filePath as text)
    tell application "Finder" to delete targetItem
  end repeat
end run
`.trim();

async function pathStillExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR")) {
      return false;
    }

    return true;
  }
}

async function filterExistingPaths(paths: string[]): Promise<string[]> {
  const checks = await Promise.all(paths.map(async (path) => ({ path, exists: await pathStillExists(path) })));
  return checks.filter((item) => item.exists).map((item) => item.path);
}

function getExecStderr(error: unknown): string | undefined {
  if (error instanceof Error && "stderr" in error && typeof error.stderr === "string") {
    const trimmed = error.stderr.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  return undefined;
}

async function trashWithFinder(paths: string[]): Promise<void> {
  for (let index = 0; index < paths.length; index += FINDER_TRASH_CHUNK_SIZE) {
    const chunk = paths.slice(index, index + FINDER_TRASH_CHUNK_SIZE);
    try {
      await execFile("/usr/bin/osascript", ["-e", FINDER_TRASH_SCRIPT, ...chunk]);
    } catch (error) {
      const stderr = getExecStderr(error);
      throw stderr ? new Error(stderr) : error;
    }
  }
}

export async function moveToTrash(paths: string[]): Promise<void> {
  try {
    await trash(paths);
  } catch (error) {
    if (process.platform !== "darwin") {
      throw error;
    }

    const remaining = await filterExistingPaths(paths);
    if (remaining.length === 0) {
      return;
    }

    await trashWithFinder(remaining);
  }
}
