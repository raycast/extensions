import * as path from "node:path";
import { branchDisplay, GitLocation, isSubmodule, worktreeName } from "./git/location";
import { IndexedItem, IndexSnapshot, itemFolder, itemName, locationOf } from "./index/snapshot";
import { samePath } from "./paths";

const SEPARATOR = " · ";

export type LocationTag = "main" | "worktree" | "no git";

/** How an indexed item is shown and searched. */
export interface ItemView {
  item: IndexedItem;
  /** Git location; missing outside git. */
  location?: GitLocation;
  /** The file name, plus a short distinguishing label when other results share the name. */
  title: string;
  /** "repo · worktree (when it differs) · branch · folder", or just the folder outside git. */
  subtitle: string;
  locationTag: LocationTag;
  /** The branch (in git), or undefined. */
  branch?: string;
  nameLower: string;
  /** Name, repo, worktree, branch, parent repo and folder, lowercased, for token search. */
  haystack: string;
}

/** Builds titles, subtitles and tags for every item of a snapshot. */
export function present(snapshot: IndexSnapshot): ItemView[] {
  const views = snapshot.items.map((item) => view(item, locationOf(snapshot, item)));
  const groups = new Map<string, ItemView[]>();
  for (const v of views) {
    const key = v.nameLower;
    const group = groups.get(key);
    if (group) {
      group.push(v);
    } else {
      groups.set(key, [v]);
    }
  }
  for (const group of groups.values()) {
    if (group.length > 1) {
      disambiguate(group);
    }
  }
  return views;
}

function view(item: IndexedItem, location: GitLocation | undefined): ItemView {
  const name = itemName(item);
  const folder = itemFolder(item);
  const branch = location ? branchDisplay(location) : undefined;
  return {
    item,
    ...(location ? { location } : {}),
    title: name,
    subtitle: subtitle(location, folder),
    locationTag: location === undefined ? "no git" : location.kind === "main" ? "main" : "worktree",
    ...(branch !== undefined ? { branch } : {}),
    nameLower: name.toLowerCase(),
    haystack: [name, location?.repoName, location && worktreeName(location), branch, location?.parentRepoName, folder]
      .filter((part) => part !== undefined)
      .join(" ")
      .toLowerCase(),
  };
}

/** "repo" or "repo (submodule of parent)". */
export function repoLabel(location: GitLocation): string {
  return isSubmodule(location) ? `${location.repoName} (submodule of ${location.parentRepoName})` : location.repoName;
}

function subtitle(location: GitLocation | undefined, folder: string): string {
  if (!location) {
    return folder;
  }
  const parts = [repoLabel(location)];
  const worktree = worktreeName(location);
  if (worktree.toLowerCase() !== location.repoName.toLowerCase()) {
    parts.push(worktree);
  }
  parts.push(branchDisplay(location), folder);
  return parts.join(SEPARATOR);
}

/** The last segment of a branch: "pr/alice/main/fasterSearch" → "fasterSearch". */
export function shortBranch(branch: string): string {
  const slash = branch.lastIndexOf("/");
  return slash >= 0 && slash < branch.length - 1 ? branch.slice(slash + 1) : branch;
}

/**
 * Gives same-named items distinct suffixes, adding detail only where labels still collide:
 * short branch ("main" for the main checkout) → repo → worktree folder → folder.
 */
function disambiguate(group: ItemView[]): void {
  const labels = group.map(baseLabel);
  const refinements: ((v: ItemView) => string | undefined)[] = [
    (v) => v.location?.repoName,
    (v) => (v.location ? worktreeName(v.location) : undefined),
    folderDetail,
  ];
  refinements.forEach((refine, r) => {
    for (const indexes of colliding(labels)) {
      // Only refine with a value that actually differs inside the colliding set.
      const values = indexes.map((i) => refine(group[i]));
      if (new Set(values.map((v) => (v ?? "").toLowerCase())).size < 2) {
        continue;
      }
      indexes.forEach((i, k) => {
        const value = values[k];
        if (value) {
          labels[i] = r === 0 ? `${value}${SEPARATOR}${labels[i]}` : `${labels[i]}${SEPARATOR}${value}`;
        }
      });
    }
  });
  group.forEach((v, i) => {
    v.title = `${itemName(v.item)}${SEPARATOR}${labels[i]}`;
  });
}

function baseLabel(v: ItemView): string {
  const location = v.location;
  if (!location) {
    return path.basename(containingFolder(v)) || itemFolder(v.item);
  }
  if (location.kind === "main") {
    return "main";
  }
  return location.branch !== undefined ? shortBranch(location.branch) : branchDisplay(location);
}

/**
 * Last resort: in git, the containing folder's name (empty at the worktree root); outside git,
 * the folder above the parent folder (the parent is already the base label).
 */
function folderDetail(v: ItemView): string {
  const folder = containingFolder(v);
  if (v.location) {
    return samePath(folder, v.location.worktreeRoot) ? "" : path.basename(folder);
  }
  return path.basename(path.dirname(folder));
}

function containingFolder(v: ItemView): string {
  return v.item.kind === "folder" ? path.dirname(v.item.path) : itemFolder(v.item);
}

function colliding(labels: string[]): number[][] {
  const byLabel = new Map<string, number[]>();
  labels.forEach((label, i) => {
    const key = label.toLowerCase();
    const list = byLabel.get(key);
    if (list) {
      list.push(i);
    } else {
      byLabel.set(key, [i]);
    }
  });
  return [...byLabel.values()].filter((list) => list.length > 1);
}
