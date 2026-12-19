import * as path from "node:path";
import { GitLocation, worktreeName } from "./git/location";
import { pathKey } from "./paths";
import { ItemView, repoLabel } from "./present";

/** One checkout of a repo and the indexed items in it. */
export interface WorktreeGroup {
  location: GitLocation;
  /** Items inside the worktree, by path; the worktree's own folder is left out (it is the group). */
  items: ItemView[];
}

/** A repo: every checkout that shares one git dir. */
export interface RepoGroup {
  commonDir: string;
  name: string;
  /** "name", or "name (submodule of parent)". */
  label: string;
  /** The main checkout, or the folder that holds the git dir (bare repos). */
  home: string;
  /** Main checkout first, then the linked worktrees by name. */
  worktrees: WorktreeGroup[];
  itemCount: number;
}

export interface RepoTree {
  /** By label, then home folder. */
  repos: RepoGroup[];
  /** Items outside any git repo, by path. */
  outsideGit: ItemView[];
}

/** Groups indexed items by repo and worktree, for browsing. */
export function groupByRepo(views: readonly ItemView[], locations: Iterable<GitLocation>): RepoTree {
  const byWorktree = new Map<string, ItemView[]>();
  const outsideGit: ItemView[] = [];
  for (const view of views) {
    const root = view.item.worktreeRoot;
    if (root === undefined) {
      outsideGit.push(view);
      continue;
    }
    if (view.item.kind === "folder" && pathKey(view.item.path) === pathKey(root)) {
      continue;
    }
    const key = pathKey(root);
    const list = byWorktree.get(key);
    if (list) {
      list.push(view);
    } else {
      byWorktree.set(key, [view]);
    }
  }

  const repos = new Map<string, RepoGroup>();
  for (const location of locations) {
    const key = pathKey(location.commonDir);
    let repo = repos.get(key);
    if (!repo) {
      repo = {
        commonDir: location.commonDir,
        name: location.repoName,
        label: repoLabel(location),
        home: path.dirname(location.commonDir),
        worktrees: [],
        itemCount: 0,
      };
      repos.set(key, repo);
    }
    const items = (byWorktree.get(pathKey(location.worktreeRoot)) ?? []).sort(byPath);
    repo.worktrees.push({ location, items });
    repo.itemCount += items.length;
    if (location.kind === "main") {
      repo.home = location.worktreeRoot;
    }
  }

  for (const repo of repos.values()) {
    repo.worktrees.sort(
      (a, b) =>
        Number(b.location.kind === "main") - Number(a.location.kind === "main") ||
        compareText(worktreeName(a.location), worktreeName(b.location)),
    );
  }
  return {
    repos: [...repos.values()].sort((a, b) => compareText(a.label, b.label) || compareText(a.home, b.home)),
    outsideGit: outsideGit.sort(byPath),
  };
}

/** The folder an item sits in, relative to `root` ("" at the root itself). */
export function folderWithin(view: ItemView, root: string): string {
  const relative = path.relative(root, path.dirname(view.item.path));
  return relative === "." ? "" : relative;
}

export function plural(count: number, noun: string): string {
  return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}

function byPath(a: ItemView, b: ItemView): number {
  return compareText(a.item.path, b.item.path);
}

function compareText(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}
