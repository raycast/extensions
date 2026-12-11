import { execFile } from "node:child_process";
import { access, copyFile, mkdir, stat, readdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const home = homedir();
const savedSearchesDir = join(home, "Library", "Saved Searches");
const maxBuffer = 256 * 1024 * 1024;

export interface SmartFolder {
  name: string;
  path: string;
  query: string;
  scopes: string[];
  userFilesOnly: boolean;
}

export interface SmartFolderItem {
  path: string;
  name: string;
  lastUsed?: number;
  modified?: number;
}

interface SavedSearchPlist {
  RawQuery?: string;
  RawQueryDict?: { RawQuery?: string; SearchScopes?: unknown[]; UserFilesOnly?: boolean };
}

const computerScopes = new Set([
  "kMDQueryScopeComputer",
  "kMDQueryScopeComputerIndexed",
  "kMDQueryScopeAllIndexed",
  "kMDQueryScopeNetwork",
  "kMDQueryScopeNetworkIndexed",
]);
const homeScopes = new Set(["kMDQueryScopeHome", "kMDQueryScopeHomeIndexed"]);
const systemPrefixes = ["/System/", "/Library/", "/private/", "/usr/", "/opt/", "/bin/", "/sbin/", "/cores/"];
const userLibrary = join(home, "Library") + "/";
const userLibraryAllowed = [join(userLibrary, "CloudStorage") + "/", join(userLibrary, "Mobile Documents") + "/"];

export interface SmartFolderList {
  folders: SmartFolder[];
  skipped: string[];
}

export async function listSmartFolders(): Promise<SmartFolderList> {
  const entries = await readdir(savedSearchesDir).catch(() => []);
  const paths = entries.filter((entry) => entry.endsWith(".savedSearch")).map((entry) => join(savedSearchesDir, entry));
  const results = await Promise.allSettled(paths.map(readSmartFolder));
  const folders: SmartFolder[] = [];
  const skipped: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled" && result.value) folders.push(result.value);
    else skipped.push(basename(paths[index], ".savedSearch"));
  });
  return { folders: folders.sort((a, b) => a.name.localeCompare(b.name)), skipped };
}

async function readSmartFolder(path: string): Promise<SmartFolder | undefined> {
  const { stdout } = await run("/usr/bin/plutil", ["-convert", "json", "-o", "-", path], { maxBuffer });
  const plist = JSON.parse(stdout) as SavedSearchPlist;
  const query = plist.RawQueryDict?.RawQuery ?? plist.RawQuery;
  if (!query) return undefined;
  return {
    name: basename(path, ".savedSearch"),
    path,
    query,
    scopes: [plist.RawQueryDict?.SearchScopes ?? []]
      .flat(2)
      .filter((scope): scope is string => typeof scope === "string"),
    userFilesOnly: plist.RawQueryDict?.UserFilesOnly ?? true,
  };
}

export function scopeToPath(scope: string): string | undefined {
  if (computerScopes.has(scope)) return undefined;
  if (homeScopes.has(scope)) return home;
  if (scope.startsWith("file://")) return decodeURIComponent(new URL(scope).pathname);
  if (scope.startsWith("/")) return scope;
  if (scope.startsWith("~")) return join(home, scope.slice(1));
  return undefined;
}

function isUserFile(path: string): boolean {
  if (systemPrefixes.some((prefix) => path.startsWith(prefix))) return false;
  if (path.startsWith(userLibrary) && !userLibraryAllowed.some((prefix) => path.startsWith(prefix))) return false;
  if (path.includes("/.") || /\.(app|framework|bundle|plugin)\//.test(path)) return false;
  return true;
}

function parseDate(value: string | undefined): number | undefined {
  if (!value || value === "(null)") return undefined;
  const time = Date.parse(value.replace(" ", "T").replace(" ", ""));
  return Number.isNaN(time) ? undefined : time;
}

const linePattern = /^(.*?)\s{3}kMDItemLastUsedDate = (.*?)\s{3}kMDItemContentModificationDate = (.*)$/s;

export async function searchSmartFolder(folder: SmartFolder): Promise<SmartFolderItem[]> {
  const onlyIn = folder.scopes.map(scopeToPath).filter((path): path is string => path !== undefined);
  const args = ["-0", "-attr", "kMDItemLastUsedDate", "-attr", "kMDItemContentModificationDate"];
  for (const path of onlyIn) args.push("-onlyin", path);
  args.push(folder.query);
  const { stdout } = await run("/usr/bin/mdfind", args, { maxBuffer });
  const items: SmartFolderItem[] = [];
  for (const record of stdout.split("\0")) {
    const match = linePattern.exec(record.trim());
    const path = match ? match[1] : record.trim();
    if (!path || (folder.userFilesOnly && !isUserFile(path))) continue;
    items.push({ path, name: basename(path), lastUsed: parseDate(match?.[2]), modified: parseDate(match?.[3]) });
  }
  return items.sort((a, b) => recency(b) - recency(a));
}

function captures(query: string, pattern: RegExp): string[] {
  return [...new Set([...query.matchAll(pattern)].map((match) => match[1]))];
}

export function describeQuery(query: string): string {
  const extensions = captures(query, /_kMDItemFileName\s*=\s*"\*\.([^"*]+)"/g).map((ext) => "." + ext.toLowerCase());
  const tags = captures(query, /kMDItemUserTags\s*=\s*"([^"*]+)\*?"/g);
  const parts: string[] = [];
  if (extensions.length) parts.push(extensions.join(", "));
  if (tags.length) parts.push("Tagged " + tags.join(", "));
  if (parts.length) return parts.join(" · ");
  const types = captures(query, /kMDItem(?:ContentTypeTree|Kind)\s*=\s*"(?:[\w-]+\.)*([^"*.]+)\*?"/g);
  const terms = captures(query, /\*\*\s*=\s*"\.?([^"*]+)\*?"/g);
  const matches = [...new Set([...types, ...terms])];
  return matches.length ? "Matches " + matches.join(", ") : "Custom search";
}

export type CriteriaKind = "extensions" | "name" | "text" | "tags" | "raw";

export interface SmartFolderDraft {
  name: string;
  kind: CriteriaKind;
  value: string;
  scopes: string[];
}

const criteriaClause: Record<Exclude<CriteriaKind, "raw">, (term: string) => string> = {
  extensions: (term) => `(_kMDItemFileName = "*.${term}"c)`,
  name: (term) => `(kMDItemDisplayName = "*${term}*"cd)`,
  text: (term) => `(** = "${term}*"cdw)`,
  tags: (term) => `(kMDItemUserTags = "${term}*"cdw)`,
};

export function splitTerms(kind: CriteriaKind, value: string): string[] {
  const separator = kind === "extensions" ? /[\s,]+/ : /\s*,\s*/;
  return value
    .split(separator)
    .map((term) => term.replace(/["\\*]/g, "").trim())
    .map((term) => (kind === "extensions" ? term.replace(/^\./, "").toLowerCase() : term))
    .filter(Boolean);
}

export function buildQuery(kind: CriteriaKind, value: string): string {
  if (kind === "raw") return value.trim();
  const clauses = splitTerms(kind, value).map(criteriaClause[kind]);
  return clauses.length > 1 ? `(${clauses.join(" || ")})` : (clauses[0] ?? "");
}

const criteriaPatterns: Record<Exclude<CriteriaKind, "raw">, RegExp> = {
  extensions: /_kMDItemFileName\s*=\s*"\*\.([^"*]+)"/g,
  name: /kMDItemDisplayName\s*=\s*"\*([^"*]+)\*"/g,
  text: /\*\*\s*=\s*"([^"*]+)\*"/g,
  tags: /kMDItemUserTags\s*=\s*"([^"*]+)\*"/g,
};

export function parseQuery(query: string): { kind: CriteriaKind; value: string } {
  const shape = (text: string) => text.replace(/[\s()]/g, "");
  for (const kind of Object.keys(criteriaPatterns) as Exclude<CriteriaKind, "raw">[]) {
    const terms = captures(query, criteriaPatterns[kind]);
    const value = terms.join(", ");
    if (terms.length && shape(buildQuery(kind, value)) === shape(query)) return { kind, value };
  }
  return { kind: "raw", value: query };
}

export function smartFolderPath(name: string): string {
  return join(savedSearchesDir, `${name}.savedSearch`);
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

async function sameFile(a: string, b: string): Promise<boolean> {
  const [first, second] = await Promise.all([stat(a), stat(b)]);
  return first.dev === second.dev && first.ino === second.ino;
}

async function validateDraft(draft: SmartFolderDraft, currentPath?: string): Promise<string> {
  const query = buildQuery(draft.kind, draft.value);
  if (!query) throw new Error("Add at least one search term");
  const path = smartFolderPath(draft.name);
  if (path !== currentPath && (await exists(path)) && !(currentPath && (await sameFile(path, currentPath)))) {
    throw new Error(`"${draft.name}" already exists`);
  }
  return query;
}

export async function createSmartFolder(draft: SmartFolderDraft): Promise<string> {
  const query = await validateDraft(draft);
  const plist = {
    CompatibleVersion: 1,
    RawQuery: query,
    RawQueryDict: { FinderFilesOnly: true, RawQuery: query, SearchScopes: draft.scopes, UserFilesOnly: true },
  };
  const source = join(tmpdir(), `smart-folder-${process.pid}-${Date.now()}.json`);
  const path = smartFolderPath(draft.name);
  await mkdir(savedSearchesDir, { recursive: true });
  await writeFile(source, JSON.stringify(plist));
  try {
    await run("/usr/bin/plutil", ["-convert", "binary1", "-o", path, source]);
  } finally {
    await rm(source, { force: true });
  }
  return path;
}

export async function updateSmartFolder(folder: SmartFolder, draft: SmartFolderDraft): Promise<string> {
  const query = await validateDraft(draft, folder.path);
  const queryChanged = query !== folder.query || JSON.stringify(draft.scopes) !== JSON.stringify(folder.scopes);
  if (queryChanged) {
    const draftPath = join(savedSearchesDir, `.${basename(folder.path)}.${process.pid}.tmp`);
    const plutil = (...args: string[]) => run("/usr/bin/plutil", [...args, draftPath]);
    try {
      await copyFile(folder.path, draftPath);
      await plutil("-replace", "RawQuery", "-string", query);
      await plutil("-replace", "RawQueryDict.RawQuery", "-string", query);
      await plutil("-replace", "RawQueryDict.SearchScopes", "-json", JSON.stringify(draft.scopes));
      await plutil("-remove", "SearchCriteria").catch(() => undefined);
      await rename(draftPath, folder.path);
    } finally {
      await rm(draftPath, { force: true });
    }
  }
  const path = smartFolderPath(draft.name);
  if (path !== folder.path) await rename(folder.path, path);
  return path;
}

export function recency(item: SmartFolderItem): number {
  return item.lastUsed ?? item.modified ?? 0;
}

export function displayPath(path: string): string {
  return path.startsWith(home) ? "~" + path.slice(home.length) : path;
}
