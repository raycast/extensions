import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Folders that are generated or vendored in practically every project. */
export const BUILT_IN_EXCLUDES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  ".turbo",
  ".cache",
  "coverage",
  "target",
  ".venv",
  "venv",
  "__pycache__",
  ".mypy_cache",
  ".pytest_cache",
  ".gradle",
  "Pods",
  "DerivedData",
  ".idea",
  ".vscode",
  ".DS_Store",
]);

interface Rule {
  regex: RegExp;
  negate: boolean;
  dirOnly: boolean;
}

function globToRegex(glob: string): string {
  let out = "";
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        out += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else out += "[^/]*";
    } else if (c === "?") out += "[^/]";
    else if (c === "[") {
      const close = glob.indexOf("]", i);
      if (close > i) {
        out += `[${glob
          .slice(i + 1, close)
          .replace(/^!/, "^")
          .replace(/\\/g, "\\\\")}]`;
        i = close;
      } else out += "\\[";
    } else out += c.replace(/[.+^${}()|\\]/g, "\\$&");
  }
  return out;
}

/** Compiles .gitignore lines. Supports negation, directory-only, anchored and ** patterns. */
export function compileIgnore(lines: string[]): Rule[] {
  const rules: Rule[] = [];
  for (const raw of lines) {
    let line = raw.replace(/\r$/, "");
    if (!line.trim() || line.startsWith("#")) continue;
    line = line.replace(/(?<!\\)\s+$/, "");
    let negate = false;
    if (line.startsWith("!")) {
      negate = true;
      line = line.slice(1);
    }
    if (line.startsWith("\\")) line = line.slice(1);
    const dirOnly = line.endsWith("/");
    if (dirOnly) line = line.slice(0, -1);
    const anchored = line.startsWith("/") || line.slice(0, -1).includes("/");
    if (line.startsWith("/")) line = line.slice(1);
    const body = globToRegex(line);
    rules.push({ regex: new RegExp(anchored ? `^${body}(?:/.*)?$` : `(?:^|/)${body}(?:/.*)?$`), negate, dirOnly });
  }
  return rules;
}

export class IgnoreMatcher {
  private readonly rules: Rule[];

  constructor(
    lines: string[] = [],
    private readonly useBuiltIns = true,
  ) {
    this.rules = compileIgnore(lines);
  }

  /** `rel` is the path relative to the project root, "/"-separated. */
  ignores(rel: string, isDir: boolean): boolean {
    const name = rel.split("/").pop() ?? rel;
    if (this.useBuiltIns && (isDir || name === ".DS_Store") && BUILT_IN_EXCLUDES.has(name)) return true;
    let ignored = false;
    // Callers don't descend into ignored folders, so "build/" only needs to match folders.
    for (const r of this.rules) {
      if (r.dirOnly && !isDir) continue;
      if (r.regex.test(rel)) ignored = !r.negate;
    }
    return ignored;
  }
}

/** Reads the project's .gitignore (if any) into a matcher that also skips the built-in folders. */
export async function loadIgnore(root: string, useGitignore = true): Promise<IgnoreMatcher> {
  if (!useGitignore) return new IgnoreMatcher([], true);
  const text = await readFile(join(root, ".gitignore"), "utf8").catch(() => "");
  return new IgnoreMatcher(text.split("\n"), true);
}
