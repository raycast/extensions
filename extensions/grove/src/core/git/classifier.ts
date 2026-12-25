import * as path from "node:path";
import { normalize, pathKey } from "../paths";
import { hasDotGit, isDirectory, isFile, readCommonDir, readCoreConfig, readGitFile, readHead } from "./files";
import { GitLocation } from "./location";

const MODULES = `${path.sep}modules${path.sep}`;
const DOT_GIT_WORKTREES = `${path.sep}.git${path.sep}worktrees${path.sep}`;

/**
 * Finds the repo, worktree and branch of folders by reading git's files. Results are cached per
 * worktree root, and every folder on the way up to a root remembers that root.
 */
export class GitClassifier {
  private readonly rootOfFolder = new Map<string, string | null>();
  private readonly locations = new Map<string, GitLocation | null>();
  private readonly bareCommonDirs = new Map<string, boolean>();

  /** The location of any folder: the nearest folder at or above it that holds `.git`. */
  classify(directory: string): GitLocation | null {
    const root = this.findWorktreeRoot(normalize(directory));
    return root === null ? null : this.classifyRoot(root);
  }

  /** The location of a worktree root (a folder that holds `.git`). Cached. */
  classifyRoot(worktreeRoot: string): GitLocation | null {
    const root = normalize(worktreeRoot);
    const key = pathKey(root);
    let location = this.locations.get(key);
    if (location === undefined) {
      location = this.load(root);
      this.locations.set(key, location);
    }
    return location;
  }

  /** Re-reads a worktree root (after a branch switch, say) and updates the cache. */
  refresh(worktreeRoot: string): GitLocation | null {
    const root = normalize(worktreeRoot);
    const location = this.load(root);
    this.locations.set(pathKey(root), location);
    return location;
  }

  clear(): void {
    this.rootOfFolder.clear();
    this.locations.clear();
    this.bareCommonDirs.clear();
  }

  private findWorktreeRoot(directory: string): string | null {
    const visited: string[] = [];
    let root: string | null = null;
    for (let current = directory; ;) {
      const cached = this.rootOfFolder.get(pathKey(current));
      if (cached !== undefined) {
        root = cached;
        break;
      }
      visited.push(current);
      if (hasDotGit(current)) {
        root = current;
        break;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }
    for (const folder of visited) {
      this.rootOfFolder.set(pathKey(folder), root);
    }
    return root;
  }

  private load(root: string): GitLocation | null {
    const dotGit = path.join(root, ".git");
    let gitDir: string;
    let commonDir: string;
    let linked = false;

    if (isDirectory(dotGit)) {
      gitDir = commonDir = dotGit;
    } else {
      const target = readGitFile(dotGit);
      if (target === null || !isDirectory(target)) {
        return null; // a broken .git file: treat the folder as not in git
      }
      gitDir = target;
      // Only linked worktrees have a commondir file; a submodule's .git file points at its own repo.
      const common = readCommonDir(target);
      linked = common !== null;
      commonDir = common ?? target;
    }

    const head = readHead(gitDir);
    const superGitDir = findSuperprojectGitDir(commonDir);
    let kind: GitLocation["kind"] = linked ? "linked" : "main";

    // A bare repo has no main checkout: its worktree on the bare repo's HEAD branch counts as "main".
    if (linked && head.branch !== undefined && this.isBare(commonDir) && readHead(commonDir).branch === head.branch) {
      kind = "main";
    }

    let parentRepoName: string | undefined;
    if (superGitDir !== null) {
      parentRepoName = this.classify(path.dirname(root))?.repoName ?? repoNameFromCommonDir(superGitDir);
    }

    const repoName = superGitDir !== null ? path.basename(commonDir) : repoNameFromCommonDir(commonDir);
    return {
      worktreeRoot: root,
      gitDir,
      commonDir,
      repoName,
      kind,
      ...(head.branch !== undefined ? { branch: head.branch } : { detachedSha: head.detachedSha }),
      ...(parentRepoName !== undefined ? { parentRepoName } : {}),
    };
  }

  private isBare(commonDir: string): boolean {
    const key = pathKey(commonDir);
    let bare = this.bareCommonDirs.get(key);
    if (bare === undefined) {
      bare = readCoreConfig(commonDir).bare;
      this.bareCommonDirs.set(key, bare);
    }
    return bare;
  }
}

/**
 * For a submodule's git dir (`<super>/.git/modules/<name>`), the superproject's git dir: the
 * longest prefix before a "modules" segment that looks like a git dir (HEAD plus config or commondir).
 */
function findSuperprojectGitDir(gitDir: string): string | null {
  const lower = gitDir.toLowerCase();
  let index = lower.lastIndexOf(MODULES);
  while (index > 0) {
    const prefix = gitDir.slice(0, index);
    if (
      isFile(path.join(prefix, "HEAD")) &&
      (isFile(path.join(prefix, "config")) || isFile(path.join(prefix, "commondir")))
    ) {
      return prefix;
    }
    index = lower.lastIndexOf(MODULES, index - 1);
  }
  return null;
}

/**
 * The repo's name from its common dir: the folder that holds `.git`; `x.git` → `x`; for a
 * dot-folder such as `.bare`, its parent folder.
 */
export function repoNameFromCommonDir(commonDir: string): string {
  const worktreesIndex = commonDir.toLowerCase().lastIndexOf(DOT_GIT_WORKTREES);
  if (worktreesIndex > 0) {
    commonDir = commonDir.slice(0, worktreesIndex + ".git".length + 1);
  }
  const name = path.basename(commonDir);
  if (name.startsWith(".")) {
    return path.basename(path.dirname(commonDir)) || name;
  }
  return name.toLowerCase().endsWith(".git") && name.length > 4 ? name.slice(0, -4) : name;
}
