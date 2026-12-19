import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { expandHome } from "./finder/context";
import { runFile } from "./shell/run";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then(
    (s) => s.isDirectory(),
    () => false,
  );
}

/** Visible subfolders of `dir`, sorted naturally. App and other bundles are left out. */
export async function listSubfolders(dir: string, limit = 300): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter(
      (e) =>
        (e.isDirectory() || e.isSymbolicLink()) &&
        !e.name.startsWith(".") &&
        !/\.(app|bundle|framework|photoslibrary|musiclibrary|tvlibrary)$/i.test(e.name),
    )
    .map((e) => e.name)
    .sort(collator.compare)
    .slice(0, limit)
    .map((name) => join(dir, name));
}

/** Folders next to the items being moved, and the folder above them. */
export async function suggestedFolders(sources: string[]): Promise<string[]> {
  const parents = [...new Set(sources.map((s) => dirname(s)))];
  const exclude = new Set(sources);
  const result: string[] = [];
  for (const parent of parents) {
    for (const sibling of await listSubfolders(parent, 60)) {
      if (!exclude.has(sibling) && (await isDirectory(sibling))) result.push(sibling);
    }
    const grand = dirname(parent);
    if (grand !== parent) result.push(grand);
  }
  return [...new Set(result)];
}

/** Common places that exist on this Mac. */
export async function standardPlaces(home: string = homedir()): Promise<string[]> {
  const candidates = [
    join(home, "Desktop"),
    join(home, "Documents"),
    join(home, "Downloads"),
    join(home, "Developer"),
    join(home, "Projects"),
    join(home, "Library", "Mobile Documents", "com~apple~CloudDocs"),
    join(home, "Pictures"),
    join(home, "Movies"),
    join(home, "Music"),
    home,
  ];
  const present = await Promise.all(candidates.map(isDirectory));
  return candidates.filter((_, i) => present[i]);
}

/** True for search text that is a path ("/x", "~", "~/x"). */
export function isPathQuery(text: string): boolean {
  const t = text.trim();
  return t.startsWith("/") || t === "~" || t.startsWith("~/");
}

/**
 * Folders matching a typed path. "~/Dev" lists folders in ~ starting with "Dev"; "~/Developer/"
 * lists everything inside ~/Developer, with the folder itself first.
 */
export async function browsePath(text: string, home: string = homedir()): Promise<string[]> {
  const typed = text.trim();
  const expanded = expandHome(typed, home);
  if (typed === "~" || typed.endsWith("/")) {
    const dir = expanded.length > 1 ? expanded.replace(/\/+$/, "") : "/";
    return (await isDirectory(dir)) ? [dir, ...(await listSubfolders(dir))] : [];
  }
  const prefix = basename(expanded).toLowerCase();
  const matches = (await listSubfolders(dirname(expanded))).filter((p) => basename(p).toLowerCase().startsWith(prefix));
  return (await isDirectory(expanded)) && !matches.includes(expanded) ? [expanded, ...matches] : matches;
}

/** A Spotlight query for folders whose name contains `term`. Quotes, wildcards and backslashes are dropped. */
export function spotlightFolderQuery(term: string): string | undefined {
  const clean = term.replace(/["*\\]/g, "").trim();
  if (clean.length < 2) return undefined;
  return `kMDItemContentType == "public.folder" && kMDItemFSName == "*${clean}*"cd`;
}

/** Finds folders by name in the home folder with Spotlight. Hidden and Library folders are skipped. */
export async function spotlightFolders(
  term: string,
  home: string = homedir(),
  limit = 40,
  signal?: AbortSignal,
): Promise<string[]> {
  const query = spotlightFolderQuery(term);
  if (!query) return [];
  try {
    const { stdout } = await runFile("/usr/bin/mdfind", ["-onlyin", home, query], { timeoutMs: 5000, signal });
    return stdout
      .split("\n")
      .filter((p) => p.startsWith("/") && !p.includes("/.") && !p.startsWith(join(home, "Library")))
      .sort((a, b) => a.split("/").length - b.split("/").length)
      .slice(0, limit);
  } catch {
    return [];
  }
}
