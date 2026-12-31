import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

// Resolved branches per directory, so remounts (scrolling, filtering) reuse
// them instead of spawning `git` again. In-flight requests are shared too,
// so items pointing at the same folder don't duplicate work. Entries expire
// after a short TTL so a checkout while the list is open is picked up on the
// next effect run instead of serving the first value forever.
const BRANCH_CACHE_TTL_MS = 30_000;

type BranchCacheEntry = { value: string | null; expiresAt: number };

const branchCache = new Map<string, BranchCacheEntry>();
const branchInflight = new Map<string, Promise<string | null>>();

// null is a cached result for a directory without a branch. Only undefined is a miss.
export function getCachedGitBranch(dir: string): string | null | undefined {
  const cached = branchCache.get(dir);
  if (!cached) return;
  if (cached.expiresAt > Date.now()) return cached.value;
  branchCache.delete(dir);
}

export async function getGitBranch(directoryPath: string): Promise<string | null> {
  let dir = directoryPath;
  if (dir.startsWith("file://")) {
    dir = fileURLToPath(dir);
  }

  try {
    const stats = await fs.promises.stat(dir);
    if (!stats.isDirectory()) {
      dir = path.dirname(dir);
    }
  } catch {
    return null;
  }

  const cached = getCachedGitBranch(dir);
  if (cached !== undefined) return cached;
  const pending = branchInflight.get(dir);
  if (pending) {
    return pending;
  }
  // resolveGitBranch never rejects (unexpected errors resolve to null), so
  // sharing the promise cannot produce unhandled rejections.
  const promise = resolveGitBranch(dir).then((branch) => {
    branchCache.set(dir, { value: branch, expiresAt: Date.now() + BRANCH_CACHE_TTL_MS });
    branchInflight.delete(dir);
    return branch;
  });
  branchInflight.set(dir, promise);
  return promise;
}

async function resolveGitBranch(directoryPath: string): Promise<string | null> {
  try {
    // Check if .git directory exists
    const gitDir = path.join(directoryPath, ".git");
    const isGitRepo = await fs.promises
      .access(gitDir)
      .then(() => true)
      .catch(() => false);

    if (!isGitRepo) {
      return null;
    }

    // Run git command to get current branch
    const { stdout } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: directoryPath,
      encoding: "utf-8",
    });

    const branch = stdout.trim();
    return branch || null;
  } catch {
    // The branch is only a decoration, so any failure (deleted or unreachable
    // folder, broken worktree link, unborn HEAD, missing git binary) just hides it.
    return null;
  }
}
