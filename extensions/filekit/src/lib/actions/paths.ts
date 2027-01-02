import { lstat, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { FileKitError } from "../errors";
import { splitName } from "../filesystem/names";

export type PathFormat = "path" | "quoted" | "name" | "stem" | "parent" | "relative" | "tilde";

export function shellQuote(value: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

export function tildePath(path: string, home: string = homedir()): string {
  return path === home ? "~" : path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

async function exists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    () => false,
  );
}

/** Nearest ancestor (or the folder itself) that contains a .git entry. */
export async function findProjectRoot(path: string): Promise<string | undefined> {
  let dir = (await stat(path).catch(() => undefined))?.isDirectory() ? path : dirname(path);
  for (;;) {
    if (await exists(join(dir, ".git"))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      return undefined;
    }
    dir = parent;
  }
}

/** Formats paths one per line ("quoted" joins with spaces). "relative" is relative to the git root, else uses ~. */
export async function formatPaths(paths: string[], format: PathFormat, home: string = homedir()): Promise<string> {
  const lines: string[] = [];
  for (const path of paths) {
    switch (format) {
      case "path":
        lines.push(path);
        break;
      case "quoted":
        lines.push(shellQuote(path));
        break;
      case "name":
        lines.push(basename(path));
        break;
      case "stem":
        lines.push(splitName(basename(path)).base);
        break;
      case "parent":
        lines.push(dirname(path));
        break;
      case "tilde":
        lines.push(tildePath(path, home));
        break;
      case "relative": {
        // Look from the parent, so a selected repo folder is relative to its enclosing project, not itself.
        const root = await findProjectRoot(dirname(path));
        lines.push(root ? relative(root, path) : tildePath(path, home));
        break;
      }
    }
  }
  const unique = format === "parent" ? [...new Set(lines)] : lines;
  return unique.join(format === "quoted" ? " " : "\n");
}

export const CONTENT_FILE_LIMIT = 1024 * 1024;
export const CONTENT_TOTAL_LIMIT = 5 * 1024 * 1024;

export function looksBinary(sample: Buffer): boolean {
  if (sample.includes(0)) {
    return true;
  }
  const text = sample.toString("utf8");
  const bad = (text.match(/�/g) ?? []).length;
  return bad > 2 && bad / Math.max(1, text.length) > 0.01;
}

/** Reads text files for Copy File Contents. Several files are joined with a header line each. */
export async function readTextContents(paths: string[]): Promise<string> {
  const parts: string[] = [];
  let total = 0;
  for (const path of paths) {
    const info = await stat(path);
    if (info.isDirectory()) {
      throw new FileKitError(
        "not-supported",
        `${basename(path)} is a folder`,
        "Copy File Contents works on text files.",
      );
    }
    if (info.size > CONTENT_FILE_LIMIT) {
      throw new FileKitError("too-large", `${basename(path)} is larger than 1 MB`);
    }
    total += info.size;
    if (total > CONTENT_TOTAL_LIMIT) {
      throw new FileKitError("too-large", "The selected files are larger than 5 MB together");
    }
    const buffer = await readFile(path);
    if (looksBinary(buffer.subarray(0, 8192))) {
      throw new FileKitError("not-supported", `${basename(path)} isn't a text file`);
    }
    const text = buffer.toString("utf8");
    parts.push(paths.length > 1 ? `==> ${basename(path)} <==\n${text}` : text);
  }
  return parts.join("\n\n");
}

/** Describes what "relative" paths are relative to, for the HUD. */
export async function relativeBaseLabel(paths: string[]): Promise<string> {
  const roots = new Set<string>();
  for (const path of paths) {
    roots.add((await findProjectRoot(dirname(path))) ?? "~");
  }
  if (roots.size !== 1) return "their projects";
  const [root] = [...roots];
  return root === "~" ? "your home folder (not in a git project)" : `the ${basename(root)} project`;
}
