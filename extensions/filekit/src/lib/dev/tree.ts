import { lstat, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { IGNORABLE_NAMES } from "../filesystem/stat";
import { type IgnoreMatcher, loadIgnore } from "./ignore";

export interface TreeOptions {
  maxDepth?: number;
  maxEntries?: number;
  includeHidden?: boolean;
  useGitignore?: boolean;
  foldersOnly?: boolean;
  signal?: AbortSignal;
}

export interface TreeResult {
  text: string;
  files: number;
  folders: number;
  truncated: boolean;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** A `tree`-style listing ("├── ", "└── ") that respects .gitignore and skips generated folders. */
export async function directoryTree(root: string, options: TreeOptions = {}): Promise<TreeResult> {
  const ignore: IgnoreMatcher = await loadIgnore(root, options.useGitignore !== false);
  const maxDepth = options.maxDepth ?? 6;
  const maxEntries = options.maxEntries ?? 2000;
  const lines = [`${basename(root) || root}/`];
  let files = 0;
  let folders = 0;
  let truncated = false;

  const visit = async (dir: string, rel: string, prefix: string, depth: number): Promise<void> => {
    if (options.signal?.aborted) throw new Error("Cancelled");
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      return;
    }
    const entries: { name: string; isDir: boolean }[] = [];
    for (const name of names) {
      if (
        IGNORABLE_NAMES.has(name) ||
        (!options.includeHidden && name.startsWith(".") && name !== ".gitignore" && name !== ".env.example")
      )
        continue;
      const info = await lstat(join(dir, name)).catch(() => undefined);
      if (!info) continue;
      const isDir = info.isDirectory();
      const childRel = rel ? `${rel}/${name}` : name;
      if (ignore.ignores(childRel, isDir)) continue;
      if (options.foldersOnly && !isDir) continue;
      entries.push({ name, isDir });
    }
    entries.sort((a, b) => (a.isDir === b.isDir ? collator.compare(a.name, b.name) : a.isDir ? -1 : 1));
    for (const [i, e] of entries.entries()) {
      if (files + folders >= maxEntries) {
        truncated = true;
        lines.push(`${prefix}└── …`);
        return;
      }
      const last = i === entries.length - 1;
      lines.push(`${prefix}${last ? "└── " : "├── "}${e.name}${e.isDir ? "/" : ""}`);
      if (e.isDir) {
        folders += 1;
        if (depth + 1 < maxDepth)
          await visit(
            join(dir, e.name),
            rel ? `${rel}/${e.name}` : e.name,
            `${prefix}${last ? "    " : "│   "}`,
            depth + 1,
          );
      } else files += 1;
    }
  };
  await visit(root, "", "", 0);
  lines.push(
    "",
    `${folders} folder${folders === 1 ? "" : "s"}, ${files} file${files === 1 ? "" : "s"}${truncated ? " (truncated)" : ""}`,
  );
  return { text: `${lines.join("\n")}\n`, files, folders, truncated };
}
