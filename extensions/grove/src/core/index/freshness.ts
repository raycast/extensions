import * as path from "node:path";
import { hasDotGit } from "../git/files";
import { listWorktrees } from "../git/worktrees";
import { pathKey } from "../paths";
import { IndexSnapshot, writeTime } from "./snapshot";

/** What changed on disk since a snapshot was built. */
export interface FreshnessReport {
  /** A catalog folder changed (a repo was cloned or removed): rescan everything. */
  needsFullRebuild: boolean;
  /** Worktrees whose HEAD moved (branch switch): reclassify. */
  headChanged: string[];
  /** Worktrees whose git index changed (files added, removed, checked out): rescan them. */
  contentChanged: string[];
  /** Worktrees whose folder or .git is gone. */
  removed: string[];
  /** New worktrees of known repos, with the catalog entry to scan them with. */
  added: { root: string; entryIndex: number }[];
  /** A repo's worktrees folder changed, so the folder stamps need refreshing. */
  stampsOutdated: boolean;
}

export function emptyReport(): FreshnessReport {
  return {
    needsFullRebuild: false,
    headChanged: [],
    contentChanged: [],
    removed: [],
    added: [],
    stampsOutdated: false,
  };
}

export function hasChanges(report: FreshnessReport): boolean {
  return (
    report.needsFullRebuild ||
    report.stampsOutdated ||
    report.headChanged.length > 0 ||
    report.contentChanged.length > 0 ||
    report.removed.length > 0 ||
    report.added.length > 0
  );
}

/**
 * Compares a snapshot's stamps with the disk: a few hundred stats (about 10 ms for a large
 * catalog) instead of walking every folder.
 */
export function checkFreshness(snapshot: IndexSnapshot): FreshnessReport {
  const report = emptyReport();
  for (const stamp of snapshot.worktrees) {
    const location = snapshot.locations[pathKey(stamp.root)];
    if (!location) {
      continue;
    }
    if (!hasDotGit(stamp.root)) {
      report.removed.push(stamp.root);
      continue;
    }
    if (writeTime(path.join(location.gitDir, "HEAD")) !== stamp.headMs) {
      report.headChanged.push(stamp.root);
    }
    if (writeTime(path.join(location.gitDir, "index")) !== stamp.indexMs) {
      report.contentChanged.push(stamp.root);
    }
  }

  for (const folder of snapshot.folders) {
    if (writeTime(folder.path) === folder.mtimeMs) {
      continue;
    }
    if (folder.commonDir === undefined) {
      report.needsFullRebuild = true;
      continue;
    }
    const commonKey = pathKey(folder.commonDir);
    let entryIndex = -1;
    for (const w of snapshot.worktrees) {
      const location = snapshot.locations[pathKey(w.root)];
      if (location && pathKey(location.commonDir) === commonKey) {
        entryIndex = Math.max(entryIndex, w.entryIndex);
      }
    }
    for (const worktree of listWorktrees(folder.commonDir)) {
      if (!snapshot.locations[pathKey(worktree.root)]) {
        report.added.push({ root: worktree.root, entryIndex });
      }
    }
    // Removals show up as a missing .git above; either way the stamp must be refreshed.
    report.stampsOutdated = true;
  }
  return report;
}
