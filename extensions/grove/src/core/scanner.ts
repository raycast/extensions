import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { CatalogEntry } from "./config";
import { GitClassifier } from "./git/classifier";
import { hasDotGit, isDirectory } from "./git/files";
import { listWorktrees } from "./git/worktrees";
import { isSameOrUnder, normalize, pathKey, realPath } from "./paths";
import { PatternList } from "./patterns";

export type ItemKind = "file" | "folder";

export interface FoundItem {
  path: string;
  kind: ItemKind;
  /** Last modified time in milliseconds since the epoch. */
  mtimeMs: number;
  /** Index of the catalog entry that found it (the first one, when entries overlap). */
  entryIndex: number;
  /** The worktree root the item lives in; missing outside git. */
  worktreeRoot?: string;
}

export interface FoundRoot {
  path: string;
  entryIndex: number;
}

export class ScanResult {
  readonly itemsByKey = new Map<string, FoundItem>();
  readonly rootsByKey = new Map<string, FoundRoot>();
  readonly missingPaths: string[] = [];
  directoriesVisited = 0;
  elapsedMs = 0;

  get items(): FoundItem[] {
    return [...this.itemsByKey.values()];
  }

  get roots(): FoundRoot[] {
    return [...this.rootsByKey.values()];
  }
}

export interface ScanOptions {
  /** Folder reads in flight at once. */
  concurrency?: number;
  signal?: AbortSignal;
  /** Called every 1,000 folders with the number of folders read so far. */
  onProgress?: (directoriesVisited: number) => void;
}

/**
 * Walks catalog folders for files matching each entry's patterns.
 *
 * - Depth counts folder levels below the start folder, and restarts at every worktree root.
 * - Every worktree of every repo found is walked too (with the entry's patterns and depth), even
 *   when it lies outside the catalog folder or beyond the depth limit.
 * - Hidden folders (such as .claude) are walked; symbolic links and junctions are not; folders
 *   named in skipFolderNames (and .git) are never entered.
 * - When entries overlap, the first entry that finds an item keeps it.
 */
export class CatalogScanner {
  private readonly skip: Set<string>;

  constructor(
    readonly classifier: GitClassifier,
    skipFolderNames: readonly string[],
    private readonly options: ScanOptions = {},
  ) {
    this.skip = new Set([...skipFolderNames, ".git"].map((n) => n.toLowerCase()));
  }

  async scan(entries: readonly CatalogEntry[]): Promise<ScanResult> {
    const started = performance.now();
    const result = new ScanResult();
    for (let i = 0; i < entries.length; i++) {
      if (!isDirectory(entries[i].path)) {
        result.missingPaths.push(entries[i].path);
        continue;
      }
      const entry = spelledLikeGit(entries[i]);
      const walk = new EntryWalk(this, entry, i, result);
      // A catalog folder may itself sit inside a worktree.
      const startRoot = hasDotGit(entry.path) ? undefined : this.classifier.classify(entry.path)?.worktreeRoot;
      await walk.walk([{ dir: entry.path, levelsLeft: entry.depth, worktreeRoot: startRoot, isStart: true }]);
      await walk.expandWorktrees();
    }
    result.elapsedMs = performance.now() - started;
    return result;
  }

  /** Re-walks a single worktree with an entry's patterns and depth (no worktree expansion). */
  async scanWorktree(worktreeRoot: string, entry: CatalogEntry, entryIndex: number): Promise<ScanResult> {
    const started = performance.now();
    const result = new ScanResult();
    const root = normalize(worktreeRoot);
    if (isDirectory(root)) {
      await new EntryWalk(this, spelledLikeGit(entry), entryIndex, result).walk([
        { dir: root, levelsLeft: entry.depth, worktreeRoot: root, isStart: true },
      ]);
    } else {
      result.missingPaths.push(root);
    }
    result.elapsedMs = performance.now() - started;
    return result;
  }

  /** @internal */
  get settings(): Required<Pick<ScanOptions, "concurrency">> & ScanOptions {
    return { ...this.options, concurrency: this.options.concurrency ?? 32 };
  }

  /** @internal */
  isSkipped(name: string): boolean {
    return this.skip.has(name.toLowerCase());
  }
}

/**
 * The entry with its folder and excludes spelled the way git spells paths. Git records where each
 * worktree is with links resolved (and, on Windows, short names expanded), so a catalog folder
 * reached through a link or a short name would otherwise be walked once under each spelling,
 * and every item in it found twice.
 */
function spelledLikeGit(entry: CatalogEntry): CatalogEntry {
  return { ...entry, path: realPath(entry.path), exclude: entry.exclude.map(realPath) };
}

interface Task {
  dir: string;
  levelsLeft: number;
  worktreeRoot: string | undefined;
  /** A start folder (catalog path or worktree root) is not a folder result in "all" mode. */
  isStart: boolean;
}

class EntryWalk {
  private readonly patterns: PatternList;
  private readonly walkedRoots = new Set<string>();
  private readonly rootsToExpand: string[] = [];

  constructor(
    private readonly scanner: CatalogScanner,
    private readonly entry: CatalogEntry,
    private readonly entryIndex: number,
    private readonly result: ScanResult,
  ) {
    this.patterns = PatternList.parse(entry.patterns);
  }

  /** Walks the given folders and everything below them, with bounded concurrency. */
  walk(initial: Task[]): Promise<void> {
    const { concurrency, signal } = this.scanner.settings;
    const stack = [...initial];
    let active = 0;
    let failed = false;
    return new Promise<void>((resolve, reject) => {
      const pump = () => {
        while (!failed && active < concurrency && stack.length > 0) {
          const task = stack.pop()!;
          active++;
          this.visit(task).then(
            (children) => {
              active--;
              for (let i = children.length - 1; i >= 0; i--) {
                stack.push(children[i]);
              }
              pump();
            },
            (error) => {
              failed = true;
              reject(error);
            },
          );
        }
        if (!failed && active === 0 && stack.length === 0) {
          resolve();
        }
      };
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      pump();
    });
  }

  /** Walks every worktree of the repos found so far, and of the repos those walks find. */
  async expandWorktrees(): Promise<void> {
    const expandedRepos = new Set<string>();
    while (this.rootsToExpand.length > 0) {
      const batch: Task[] = [];
      for (const root of this.rootsToExpand.splice(0)) {
        const location = this.scanner.classifier.classifyRoot(root);
        if (location === null || expandedRepos.has(pathKey(location.commonDir))) {
          continue;
        }
        expandedRepos.add(pathKey(location.commonDir));
        for (const worktree of listWorktrees(location.commonDir)) {
          if (
            this.walkedRoots.has(pathKey(worktree.root)) ||
            this.isExcluded(worktree.root) ||
            !isDirectory(worktree.root)
          ) {
            continue;
          }
          batch.push({ dir: worktree.root, levelsLeft: this.entry.depth, worktreeRoot: worktree.root, isStart: true });
        }
      }
      if (batch.length > 0) {
        await this.walk(batch);
      }
    }
  }

  private async visit(task: Task): Promise<Task[]> {
    this.scanner.settings.signal?.throwIfAborted();
    const result = this.result;
    result.directoriesVisited++;
    if (result.directoriesVisited % 1000 === 0) {
      this.scanner.settings.onProgress?.(result.directoriesVisited);
    }

    let dirents: fs.Dirent[];
    try {
      dirents = await fsp.readdir(task.dir, { withFileTypes: true });
    } catch {
      dirents = []; // vanished or unreadable: treat as empty
    }

    let sawDotGit = false;
    const files: string[] = [];
    const folders: string[] = [];
    for (const d of dirents) {
      const name = d.name;
      if (name.toLowerCase() === ".git") {
        sawDotGit = true;
      } else if (d.isDirectory()) {
        if (!this.scanner.isSkipped(name)) {
          folders.push(name);
        }
      } else if (this.patterns.matches(name)) {
        // Files, and links that match a file pattern. Linked folders are never walked.
        files.push(name);
      }
    }

    let { worktreeRoot, levelsLeft } = task;
    if (sawDotGit) {
      const key = pathKey(task.dir);
      if (this.walkedRoots.has(key)) {
        return []; // already walked for this entry (reached by recursion and via the worktree list)
      }
      this.walkedRoots.add(key);
      worktreeRoot = task.dir;
      levelsLeft = this.entry.depth;
      if (!result.rootsByKey.has(key)) {
        result.rootsByKey.set(key, { path: task.dir, entryIndex: this.entryIndex });
      }
      this.rootsToExpand.push(task.dir);
      if (this.entry.folders !== "none") {
        await this.add(task.dir, "folder", worktreeRoot);
      }
    } else if (this.entry.folders === "all" && !task.isStart) {
      await this.add(task.dir, "folder", worktreeRoot);
    }

    await Promise.all(files.map((name) => this.add(path.join(task.dir, name), "file", worktreeRoot)));

    if (levelsLeft <= 0) {
      return [];
    }
    const children: Task[] = [];
    for (const name of folders) {
      const dir = path.join(task.dir, name);
      if (!this.isExcluded(dir)) {
        children.push({ dir, levelsLeft: levelsLeft - 1, worktreeRoot, isStart: false });
      }
    }
    return children;
  }

  private async add(itemPath: string, kind: ItemKind, worktreeRoot: string | undefined): Promise<void> {
    const key = pathKey(itemPath);
    if (this.result.itemsByKey.has(key)) {
      return; // first entry wins
    }
    let mtimeMs: number;
    try {
      mtimeMs = (await fsp.stat(itemPath)).mtimeMs;
    } catch {
      return; // vanished, or a broken link
    }
    if (!this.result.itemsByKey.has(key)) {
      this.result.itemsByKey.set(key, {
        path: itemPath,
        kind,
        mtimeMs,
        entryIndex: this.entryIndex,
        ...(worktreeRoot !== undefined ? { worktreeRoot } : {}),
      });
    }
  }

  private isExcluded(p: string): boolean {
    return this.entry.exclude.some((excluded) => isSameOrUnder(p, excluded));
  }
}
