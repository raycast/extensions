/**
 * Read what `brew cleanup` prints.
 *
 * `brew cleanup` has no `--json`, so this is a line parser over `cleanup.rb`'s
 * `Would remove:` / `Removing:` output. Two things it does are easy to miss:
 *
 * - It also runs `autoremove`, which UNINSTALLS formulae nothing needs any more.
 * - When one keg can't be deleted it warns, carries on, and exits 1 at the end,
 *   so a run that freed gigabytes still looks like a failure.
 */

import { basename, dirname, join } from "node:path";
import { parseBrewSize } from "./dry-run";

export type CleanupKind = "keg" | "dependency" | "download" | "other";

export interface CleanupItem {
  /** Stable between a dry run and the real one, so a row can be ticked off. */
  id: string;
  kind: CleanupKind;
  name: string;
  version?: string;
  /** What sets a row apart when it has no version: "6 files", "Broken link". */
  detail?: string;
  /** Tells apart rows that share a name and version: a bottle's "Manifest", a cache folder's hash. */
  label?: string;
  path?: string;
  size?: string;
  bytes: number;
  /** Only old files inside it go, so the folder itself stays. */
  pruned?: true;
  /** Shown by a dry run, but a real run removes it without printing its path. */
  unnamed?: true;
}

/** An old version Homebrew itself decided to leave alone. */
export interface CleanupSkip {
  path: string;
  name: string;
  version: string;
  reason: string;
  /** Skipped only because the current version is not installed yet. */
  needsUpgrade: boolean;
}

export interface CleanupOutput {
  items: CleanupItem[];
  skipped: CleanupSkip[];
  denied: string[];
  /** Paths brew warned it could not delete, kegs and everything else. */
  failedPaths: string[];
  /** brew's own total, e.g. "7.5GB". */
  freed?: string;
}

export interface Roots {
  cellar: string;
  /** Homebrew's own git checkout: the prefix on Apple silicon, `<prefix>/Homebrew` on Intel. */
  repository: string;
}

const REMOVE_LINE = /^(?:Would remove|Removing)(?: \((broken link|empty directory)\))?: ?(.+)$/;
/** `git clean -n`'s own wording, for old vendored Ruby files: no colon, relative to the repository. */
const GIT_CLEAN_LINE = /^Would remove (Library\/.+?)\/?$/;
const UNINSTALL_LINE = /^Uninstalling (\/.+)$/;
const PRUNE_LINE = /^(?:Would prune|Pruning) (\d+ files?) from: (.+?)(?:\.\.\.)?$/;
const AUTOREMOVE_HEADER = /^==> Would autoremove (\d+) unneeded formula/;
const FREED_LINE = /^==> This operation (?:would free|has freed) approximately (\S+) of disk space/;
/** brew announces a removal BEFORE trying it, and some failures only warn (exit 0). */
const FAILED_WARNING = /^Warning: (?:Permission denied|Operation not permitted|Directory not empty) @ \S+ - (\/.+)$/;
const DENIED_HEADER = /^Error: Could not cleanup old kegs!/;
const ARCHIVE_EXTENSION = /\.(?:tar\.\w+|tgz|tbz|zip|dmg|pkg|jar|gz|xz|ttf|otf|git|bottle\.\S+)$/i;

/** `path... (37 files, 46.5MB)` → its path, file count and size. */
function splitUsage(text: string): { path: string; detail?: string; size?: string; bytes: number } {
  const match = /^(.+?)(?:\.\.\.)? \(([^()]*)\)$/.exec(text);
  if (!match) return { path: text.replace(/\.\.\.$/, ""), bytes: 0 };
  const parts = match[2].split(/, (?=\S+$)/);
  const size = parts[parts.length - 1];
  return { path: match[1], detail: parts.length > 1 ? parts[0] : undefined, size, bytes: parseBrewSize(size) ?? 0 };
}

/** `<cellar>/<name>/<version>` → name and version; undefined for anything else. */
export function kegParts(path: string, cellar: string): { name: string; version: string } | undefined {
  if (!path.startsWith(`${cellar}/`)) return undefined;
  const parts = path.slice(cellar.length + 1).split("/");
  if (parts.length !== 2 || parts.some((part) => part === "" || part === "." || part === "..")) return undefined;
  return { name: parts[0], version: parts[1] };
}

const dependencyId = (name: string) => `dependency:${name}`;

function describePath(path: string, roots: Roots): Pick<CleanupItem, "kind" | "name" | "version" | "label"> {
  const keg = kegParts(path, roots.cellar);
  if (keg) return { kind: "keg", ...keg };

  const file = basename(path);
  const separator = file.indexOf("--");
  if (separator > 0) {
    const name = file.slice(0, separator);
    return {
      kind: "download",
      name: name.replace(/_bottle_manifest$/, ""),
      version: file.slice(separator + 2).replace(ARCHIVE_EXTENSION, ""),
      ...(name.endsWith("_bottle_manifest") && { label: "Manifest" }),
    };
  }
  if (path.includes("/vendor/portable-ruby/")) return { kind: "other", name: "portable-ruby", version: file };
  // Bootsnap keeps one folder per hash: named after its parent, with a short hash to tell two apart.
  return /^[0-9a-f]{32,}$/.test(file)
    ? { kind: "other", name: basename(dirname(path)), label: file.slice(0, 7) }
    : { kind: "other", name: file };
}

/** One removal, from a single line of either a dry run or a real one. */
export function parseCleanupLine(line: string, roots: Roots): CleanupItem | undefined {
  const uninstalled = UNINSTALL_LINE.exec(line);
  if (uninstalled) {
    const { path, ...usage } = splitUsage(uninstalled[1]);
    const keg = kegParts(path, roots.cellar);
    return keg && { id: dependencyId(keg.name), kind: "dependency", ...keg, path, ...usage };
  }

  const prune = PRUNE_LINE.exec(line);
  if (prune) {
    return { id: prune[2], path: prune[2], ...describePath(prune[2], roots), detail: prune[1], bytes: 0, pruned: true };
  }

  const vendored = GIT_CLEAN_LINE.exec(line);
  if (vendored) {
    const path = join(roots.repository, vendored[1]);
    return { id: path, kind: "other", name: basename(path), path, detail: "Old Ruby files", bytes: 0, unnamed: true };
  }

  const removal = REMOVE_LINE.exec(line);
  if (!removal) return undefined;
  if (removal[1]) {
    const detail = removal[1] === "broken link" ? "Broken link" : "Empty directory";
    return {
      id: removal[2],
      kind: "other",
      name: basename(removal[2]),
      path: removal[2],
      detail,
      bytes: 0,
      unnamed: true,
    };
  }
  const { path, ...usage } = splitUsage(removal[2]);
  return { id: path, path, ...describePath(path, roots), ...usage };
}

function skipReason(text: string, missing: RegExpExecArray | null): string {
  if (missing) return `${missing[1]} not installed`;
  if (text.includes("being linked")) return "Linked";
  if (text.includes("being pinned")) return "Pinned";
  return text.replace(/^as it is needed/, "Needed");
}

function parseSkip(line: string, roots: Roots): CleanupSkip | undefined {
  const match = /^Warning: Skipping (?:\(old\) )?(\/\S+?):? (.+)$/.exec(line);
  const keg = match && kegParts(match[1], roots.cellar);
  if (!match || !keg) return undefined;
  const missing = /^most recent version (\S+) not installed/.exec(match[2]);
  return { path: match[1], ...keg, reason: skipReason(match[2], missing), needsUpgrade: missing !== null };
}

export function parseCleanup(stdout: string, stderr: string, roots: Roots): CleanupOutput {
  const items = new Map<string, CleanupItem>();
  let freed: string | undefined;
  let dependenciesLeft = 0;

  for (const line of stdout.split("\n")) {
    if (dependenciesLeft > 0 && line.trim()) {
      dependenciesLeft -= 1;
      const name = basename(line.trim()); // full names carry their tap
      items.set(dependencyId(name), { id: dependencyId(name), kind: "dependency", name, bytes: 0 });
      continue;
    }
    const header = AUTOREMOVE_HEADER.exec(line);
    if (header) {
      dependenciesLeft = Number(header[1]);
      continue;
    }
    freed = FREED_LINE.exec(line)?.[1] ?? freed;
    const item = parseCleanupLine(line, roots);
    if (item) items.set(item.id, item);
  }

  const skipped: CleanupSkip[] = [];
  const denied: string[] = [];
  const failedPaths: string[] = [];
  let inDenied = false;
  for (const line of stderr.split("\n")) {
    if (DENIED_HEADER.test(line)) {
      inDenied = true;
      continue;
    }
    if (inDenied && /^\s+\//.test(line)) {
      denied.push(line.trim());
      continue;
    }
    inDenied = false;
    const failed = FAILED_WARNING.exec(line);
    if (failed) failedPaths.push(failed[1]);
    const skip = parseSkip(line, roots);
    if (skip) skipped.push(skip);
  }

  return { items: [...items.values()], skipped, denied, failedPaths, freed };
}

/**
 * Which of `exempt` Homebrew would clean up anyway, given the stderr of a dry
 * run that named them all. A `brew.env` file replaces the variable we pass, so
 * the only proof that a formula is protected is brew refusing it.
 */
export function unprotected(exempt: string[], stderr: string): string[] {
  const refused = new Set([...stderr.matchAll(/Refusing to clean (\S+) because/g)].map((match) => basename(match[1])));
  return exempt.filter((name) => !refused.has(name));
}
