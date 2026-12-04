import { IndexSnapshot } from "./index/snapshot";
import { ItemView, present } from "./present";

export const DEFAULT_MAX_RESULTS = 200;

/** Anything that knows when a path was last launched (ms since the epoch). */
export interface LaunchTimes {
  lastLaunched(path: string): number | undefined;
}

/**
 * In-memory search over a snapshot. Every whitespace-separated token must appear in the item's
 * name, repo, worktree, branch or folder path, so "foo feature-x" finds Foo.sln in the
 * feature-x worktree.
 */
export class SearchIndex {
  readonly views: ItemView[];

  constructor(readonly snapshot: IndexSnapshot) {
    this.views = present(snapshot);
  }

  /**
   * Matching items: most recently launched through Grove first, then items whose file name
   * contains a token, then most recently modified.
   */
  search(query: string | undefined, history?: LaunchTimes, maxResults = DEFAULT_MAX_RESULTS): ItemView[] {
    const tokens = tokenize(query);
    const matches =
      tokens.length === 0 ? this.views : this.views.filter((v) => tokens.every((t) => v.haystack.includes(t)));

    return matches
      .map((v) => ({
        v,
        launched: history?.lastLaunched(v.item.path) ?? 0,
        nameMatch: tokens.length > 0 && tokens.some((t) => v.nameLower.includes(t)),
        titleLower: v.title.toLowerCase(),
      }))
      .sort(
        (a, b) =>
          b.launched - a.launched ||
          Number(b.nameMatch) - Number(a.nameMatch) ||
          b.v.item.mtimeMs - a.v.item.mtimeMs ||
          (a.titleLower < b.titleLower ? -1 : a.titleLower > b.titleLower ? 1 : 0),
      )
      .slice(0, maxResults)
      .map((x) => x.v);
  }
}

export function tokenize(query: string | undefined): string[] {
  return (query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}
