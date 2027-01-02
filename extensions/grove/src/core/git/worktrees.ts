import * as fs from "node:fs";
import * as path from "node:path";
import { normalize, resolveFrom } from "../paths";
import { isDirectory, isFile, readCoreConfig, readFirstLine } from "./files";

export interface WorktreeInfo {
  root: string;
  isMainCheckout: boolean;
  isLocked: boolean;
}

/**
 * Every worktree of a repo, from its common dir: the main checkout first (none for a bare repo),
 * then each linked worktree in `<commonDir>/worktrees`. Worktrees whose folder is gone
 * ("prunable") are skipped; locked ones are kept.
 */
export function listWorktrees(commonDir: string): WorktreeInfo[] {
  const result: WorktreeInfo[] = [];
  const main = mainCheckout(commonDir);
  if (main !== null) {
    result.push({ root: main, isMainCheckout: true, isLocked: false });
  }

  const adminRoot = path.join(commonDir, "worktrees");
  let adminDirs: string[];
  try {
    adminDirs = fs
      .readdirSync(adminRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(adminRoot, d.name));
  } catch {
    return result;
  }

  for (const adminDir of adminDirs) {
    // worktrees/<name>/gitdir holds the path of the worktree's .git file, absolute or
    // (with worktree.useRelativePaths) relative to worktrees/<name>.
    const line = readFirstLine(path.join(adminDir, "gitdir"));
    if (!line) {
      continue;
    }
    const dotGit = resolveFrom(adminDir, line);
    if (!isFile(dotGit)) {
      continue; // prunable: the folder was deleted without "git worktree remove"
    }
    result.push({
      root: normalize(path.dirname(dotGit)),
      isMainCheckout: false,
      isLocked: fs.existsSync(path.join(adminDir, "locked")),
    });
  }
  return result;
}

function mainCheckout(commonDir: string): string | null {
  const core = readCoreConfig(commonDir);
  if (core.bare) {
    return null;
  }
  if (core.worktree !== undefined) {
    return isDirectory(core.worktree) ? core.worktree : null;
  }
  return path.basename(commonDir).toLowerCase() === ".git" ? path.dirname(commonDir) : null;
}
