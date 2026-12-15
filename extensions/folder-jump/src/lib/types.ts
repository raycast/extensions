export interface FolderEntry {
  /** Absolute path, no trailing slash. */
  path: string;
  /** Path shown to the user, with the home folder replaced by "~". */
  display: string;
  /** Lower-cased last path segment. */
  nameLower: string;
  /** Lower-cased display path. */
  displayLower: string;
  /** Number of segments below the home folder (or below "/" outside home). */
  depth: number;
  hidden: boolean;
  /** Folder contains a project marker such as .git or package.json. */
  isProject: boolean;
}

export interface IndexMeta {
  version: number;
  builtAt: number;
  durationMs: number;
  method: "fd" | "node";
  roots: string[];
  count: number;
  /** Project root path → lower-cased description text (README heading/intro, manifest description and keywords, git remote name). */
  projects: Record<string, string>;
  /** Lower-cased path → zoxide score. */
  zoxide: Record<string, number>;
}

export interface UsageState {
  /** path → [open count, last opened epoch ms] */
  history: Record<string, [number, number]>;
  /** normalized query → path → times picked */
  learned: Record<string, Record<string, number>>;
}

export interface SearchContext {
  home: string;
  meta: IndexMeta;
  /** lower-cased keyword → absolute paths */
  keywords: Map<string, string[]>;
  usage: UsageState;
  now: number;
}

export type MatchReason = "name" | "path" | "keyword" | "project" | "learned" | "recent";

export interface SearchResult {
  entry: FolderEntry;
  score: number;
  reasons: MatchReason[];
}
