import * as fs from "node:fs";
import * as path from "node:path";
import { resolveFrom } from "../paths";

/**
 * Reads git's own files (HEAD, .git files, commondir, config) directly. Grove never starts a git
 * process: reading a few small files is about a thousand times faster than spawning git per repo.
 */

/** First line of a file, trimmed, or null if it can't be read. */
export function readFirstLine(file: string): string | null {
  try {
    const text = fs.readFileSync(file, "utf8");
    const end = text.search(/\r?\n/);
    return (end < 0 ? text : text.slice(0, end)).trim();
  } catch {
    return null;
  }
}

export interface Head {
  branch?: string;
  detachedSha?: string;
}

/** The branch HEAD points at (without "refs/heads/"), or the first 7 characters of a detached sha. */
export function readHead(gitDir: string): Head {
  const head = readFirstLine(path.join(gitDir, "HEAD"));
  if (head === null) {
    return { detachedSha: "unknown" };
  }
  if (head.startsWith("ref:")) {
    const ref = head.slice(4).trim();
    return { branch: ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref };
  }
  return { detachedSha: head.length > 7 ? head.slice(0, 7) : head };
}

/** The git dir a `.git` file points at ("gitdir: <path>", relative to the file's folder), or null. */
export function readGitFile(dotGitFile: string): string | null {
  const line = readFirstLine(dotGitFile);
  if (line === null || !line.toLowerCase().startsWith("gitdir:")) {
    return null;
  }
  return resolveFrom(path.dirname(dotGitFile), line.slice("gitdir:".length));
}

/** The common dir named in `<gitDir>/commondir`, which only linked worktrees have; otherwise null. */
export function readCommonDir(gitDir: string): string | null {
  const line = readFirstLine(path.join(gitDir, "commondir"));
  return line === null ? null : resolveFrom(gitDir, line);
}

export interface CoreConfig {
  bare: boolean;
  /** core.worktree, resolved against the git dir. */
  worktree?: string;
}

/** `core.bare` and `core.worktree` from `<gitDir>/config`. */
export function readCoreConfig(gitDir: string): CoreConfig {
  let text: string;
  try {
    text = fs.readFileSync(path.join(gitDir, "config"), "utf8");
  } catch {
    return { bare: false };
  }
  let inCore = false;
  const result: CoreConfig = { bare: false };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inCore = line.toLowerCase() === "[core]";
      continue;
    }
    const eq = line.indexOf("=");
    if (!inCore || eq < 0) {
      continue;
    }
    const key = line.slice(0, eq).trim().toLowerCase();
    const value = line
      .slice(eq + 1)
      .trim()
      .replace(/^"+|"+$/g, "");
    if (key === "bare") {
      result.bare = value.toLowerCase() === "true";
    } else if (key === "worktree") {
      result.worktree = resolveFrom(gitDir, value);
    }
  }
  return result;
}

export function isFile(p: string): boolean {
  return fs.statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;
}

export function isDirectory(p: string): boolean {
  return fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

/** True when `dir` has a `.git` file or folder, i.e. it is a worktree root. */
export function hasDotGit(dir: string): boolean {
  return fs.statSync(path.join(dir, ".git"), { throwIfNoEntry: false }) !== undefined;
}
