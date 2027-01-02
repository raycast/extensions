import * as path from "node:path";

/** "main": a repo's main checkout (or a bare repo's worktree on its HEAD branch). "linked": `git worktree add`. */
export type WorktreeKind = "main" | "linked";

/** Where a folder lives in git. Plain data, so it can be stored in the index cache. */
export interface GitLocation {
  /** The folder that holds `.git` (a file or a folder). */
  worktreeRoot: string;
  /** This worktree's own git dir (HEAD, index). */
  gitDir: string;
  /** The repo's shared git dir (objects, refs, worktrees/). */
  commonDir: string;
  repoName: string;
  kind: WorktreeKind;
  /** Branch name without "refs/heads/"; missing when HEAD is detached. */
  branch?: string;
  /** First 7 characters of the commit when HEAD is detached. */
  detachedSha?: string;
  /** For a submodule: the repo it lives in. */
  parentRepoName?: string;
}

export function worktreeName(location: GitLocation): string {
  return path.basename(location.worktreeRoot);
}

/** The branch, or "detached @ <sha>". */
export function branchDisplay(location: GitLocation): string {
  return location.branch ?? `detached @ ${location.detachedSha ?? "unknown"}`;
}

export function isSubmodule(location: GitLocation): boolean {
  return location.parentRepoName !== undefined;
}
