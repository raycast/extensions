import * as fs from "node:fs";
import * as path from "node:path";
import { JsonNode, JsoncError, lineColumn, parseJsonc } from "./jsonc";
import { expandEnv, ExpandOptions, nameWithoutExtension, normalize } from "./paths";
import { PatternList } from "./patterns";

export const CONFIG_FILE_NAME = "grove.json";

/** Which folders appear as results of their own. */
export type FolderResults = "none" | "repoRoots" | "all";

/** One folder to index, like a Launchy catalog entry. */
export interface CatalogEntry {
  /** Folder to scan; environment variables are expanded and the path is normalized. */
  path: string;
  /** File patterns separated by ';' or ',' (e.g. "*.sln;*.slnx"). */
  patterns: string;
  /** Folder levels to descend. The count restarts at every git worktree root. */
  depth: number;
  folders: FolderResults;
  /** Full paths to leave out, including everything below them. */
  exclude: string[];
}

/** An extra way to open files that match `pattern`. */
export interface OpenWithRule {
  pattern: string;
  /** Action name. Defaults to "Open with <command>". */
  name: string;
  /** Program to run. Environment variables and placeholders are expanded. */
  command: string;
  /** Arguments, with placeholders such as {path}, {dir}, {worktree}. */
  args: string;
  /** Working folder; defaults to {dir}. */
  workingDir?: string;
  /** When true, this rule replaces Enter for matching files. */
  default: boolean;
}

export interface GroveConfig {
  catalog: CatalogEntry[];
  /** Folder names never descended into, anywhere (case-insensitive). */
  skipFolderNames: string[];
  openWith: OpenWithRule[];
}

/** Result of loading grove.json. `config` is null when the file could not be read or parsed at all. */
export interface ConfigLoadResult {
  config: GroveConfig | null;
  /** Human-readable problems. Entries with problems are left out of `config`. */
  problems: string[];
}

/** The grove.json written on first run. Kept as text so it can carry comments. */
export function defaultConfigText(platform: NodeJS.Platform = process.platform): string {
  const windows = platform === "win32";
  const envExample = windows ? "%USERPROFILE%" : "~ or $HOME";
  const catalogPath = windows ? "D:\\\\src" : "~/src";
  const openWith = windows
    ? `[
    {
      "pattern": "*.code-workspace",
      "name": "Open in VS Code",
      "command": "code",
      "args": "\\"{path}\\"",
      "default": true
    },
    {
      "pattern": "*.ps1",
      "name": "Run in Terminal",
      "command": "wt.exe",
      "args": "-d \\"{dir}\\" pwsh -NoExit -File \\"{path}\\""
    }
  ]`
    : `[
    {
      "pattern": "*.code-workspace",
      "name": "Open in VS Code",
      "command": "open",
      "args": "-a \\"Visual Studio Code\\" \\"{path}\\"",
      "default": true
    }
  ]`;

  return `// Grove catalog. Changes are picked up the next time Grove opens.
//
// catalog: folders to index.
//   path      folder to scan (environment variables such as ${envExample} work)
//   patterns  file patterns separated by ';' (e.g. "*.sln;*.slnx")
//   depth     folder levels to descend; the count restarts at every git worktree root
//   folders   "none" | "repoRoots" (each checkout and worktree folder) | "all" (every folder)
//   exclude   full paths to leave out, including everything below them
//
// skipFolderNames: folder names never descended into, anywhere.
//
// openWith: extra ways to open files.
//   Placeholders: {path} {dir} {worktree} {name} {repo} {branch}
//   "default": true makes the rule replace Enter for matching files.
{
  "catalog": [
    {
      "path": "${catalogPath}",
      "patterns": "*.sln;*.slnx",
      "depth": 10,
      "folders": "repoRoots",
      "exclude": []
    }
  ],
  "skipFolderNames": ["bin", "obj", "node_modules", ".git", ".vs", "packages"],
  "openWith": ${openWith}
}
`;
}

/** Reads grove.json from `directory`, writing the default file first if it does not exist. */
export function loadConfig(directory: string, options: ExpandOptions = {}): ConfigLoadResult {
  const file = path.join(directory, CONFIG_FILE_NAME);
  let text: string;
  try {
    if (!fs.existsSync(file)) {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(file, defaultConfigText(options.platform));
    }
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    return { config: null, problems: [`${CONFIG_FILE_NAME}: ${(e as Error).message}`] };
  }
  return parseConfig(text, options);
}

/** Parses and validates grove.json text. */
export function parseConfig(text: string, options: ExpandOptions = {}): ConfigLoadResult {
  let root: JsonNode;
  let raw: RawConfig | null;
  try {
    root = parseJsonc(text);
    raw = readRoot(root);
  } catch (e) {
    if (e instanceof JsoncError || e instanceof ShapeError) {
      const { line, column } = lineColumn(text, e.offset);
      const at = e instanceof ShapeError && e.jsonPath !== "$" ? ` (at ${e.jsonPath})` : "";
      return { config: null, problems: [`${CONFIG_FILE_NAME} line ${line}, column ${column}${at}: ${e.message}`] };
    }
    throw e;
  }
  if (raw === null) {
    return { config: null, problems: [`${CONFIG_FILE_NAME} is empty.`] };
  }

  const problems: string[] = [];
  const catalog = validateList(raw.catalog, (entry) => validateEntry(entry, options), "catalog", problems);
  const openWith = validateList(raw.openWith, validateRule, "openWith", problems);
  const skipFolderNames = raw.skipFolderNames.filter((n): n is string => !!n && !!n.trim()).map((n) => n.trim());
  return { config: { catalog, skipFolderNames, openWith }, problems };
}

// ---- validation -------------------------------------------------------------------------------

interface RawEntry {
  path: string | null;
  patterns: string | null;
  depth: number;
  folders: FolderResults;
  exclude: (string | null)[] | null;
}

interface RawRule {
  pattern: string | null;
  name: string | null;
  command: string | null;
  args: string | null;
  workingDir: string | null;
  default: boolean;
}

interface RawConfig {
  catalog: (RawEntry | null)[];
  skipFolderNames: (string | null)[];
  openWith: (RawRule | null)[];
}

function validateList<TRaw, T>(
  items: (TRaw | null)[],
  validate: (item: TRaw) => T | string,
  section: string,
  problems: string[],
): T[] {
  const valid: T[] = [];
  items.forEach((item, i) => {
    const result = item === null ? "entry is empty" : validate(item);
    if (typeof result === "string") {
      problems.push(`${section}[${i}]: ${result}`);
    } else {
      valid.push(result);
    }
  });
  return valid;
}

function validateEntry(raw: RawEntry, options: ExpandOptions): CatalogEntry | string {
  if (!raw.path || !raw.path.trim()) {
    return '"path" is missing.';
  }
  if (PatternList.parse(raw.patterns).isEmpty && raw.folders !== "all") {
    return '"patterns" is missing.';
  }
  if (raw.depth < 0) {
    return '"depth" must be 0 or more.';
  }
  const normalizePath = (p: string) => normalize(expandEnv(p.trim(), options));
  return {
    path: normalizePath(raw.path),
    patterns: raw.patterns ?? "",
    depth: raw.depth,
    folders: raw.folders,
    exclude: (raw.exclude ?? []).filter((p): p is string => !!p && !!p.trim()).map(normalizePath),
  };
}

function validateRule(raw: RawRule): OpenWithRule | string {
  if (PatternList.parse(raw.pattern).isEmpty) {
    return '"pattern" is missing.';
  }
  if (!raw.command || !raw.command.trim()) {
    return '"command" is missing.';
  }
  const name = raw.name && raw.name.trim() ? raw.name : `Open with ${nameWithoutExtension(raw.command)}`;
  return {
    pattern: raw.pattern ?? "",
    name,
    command: raw.command,
    args: raw.args ?? "",
    ...(raw.workingDir ? { workingDir: raw.workingDir } : {}),
    default: raw.default,
  };
}

// ---- shape (types and unknown properties) ------------------------------------------------------

class ShapeError extends Error {
  constructor(
    message: string,
    readonly offset: number,
    readonly jsonPath: string,
  ) {
    super(message);
    this.name = "ShapeError";
  }
}

type Readers = Record<string, (node: JsonNode, jsonPath: string) => unknown>;

function readObject<T>(node: JsonNode, jsonPath: string, readers: Readers, defaults: T): T {
  if (node.type !== "object") {
    throw new ShapeError("Expected an object.", node.offset, jsonPath);
  }
  const result: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
  for (const member of node.members) {
    const memberPath = `${jsonPath}.${member.key}`;
    const read = Object.prototype.hasOwnProperty.call(readers, member.key) ? readers[member.key] : undefined;
    if (!read) {
      throw new ShapeError(
        `Unknown property "${member.key}". Known properties: ${Object.keys(readers).join(", ")}.`,
        member.keyOffset,
        memberPath,
      );
    }
    result[member.key] = read(member.value, memberPath);
  }
  return result as T;
}

function readList<T>(
  item: (node: JsonNode, jsonPath: string) => T,
): (node: JsonNode, jsonPath: string) => (T | null)[] | null {
  return (node, jsonPath) => {
    if (node.type === "null") return null;
    if (node.type !== "array") throw new ShapeError("Expected a list in [ ].", node.offset, jsonPath);
    return node.items.map((n, i) => (n.type === "null" ? null : item(n, `${jsonPath}[${i}]`)));
  };
}

function readString(node: JsonNode, jsonPath: string): string | null {
  if (node.type === "null") return null;
  if (node.type !== "string") throw new ShapeError("Expected a string in double quotes.", node.offset, jsonPath);
  return node.value;
}

function readWholeNumber(node: JsonNode, jsonPath: string): number {
  if (node.type !== "number" || !Number.isInteger(node.value)) {
    throw new ShapeError("Expected a whole number.", node.offset, jsonPath);
  }
  return node.value;
}

function readBoolean(node: JsonNode, jsonPath: string): boolean {
  if (node.type !== "boolean") throw new ShapeError("Expected true or false.", node.offset, jsonPath);
  return node.value;
}

function readFolders(node: JsonNode, jsonPath: string): FolderResults {
  if (node.type === "string" && (node.value === "none" || node.value === "repoRoots" || node.value === "all")) {
    return node.value;
  }
  throw new ShapeError('Expected "none", "repoRoots" or "all".', node.offset, jsonPath);
}

function readEntry(node: JsonNode, jsonPath: string): RawEntry {
  return readObject<RawEntry>(
    node,
    jsonPath,
    {
      path: readString,
      patterns: readString,
      depth: readWholeNumber,
      folders: readFolders,
      exclude: readList(readString),
    },
    { path: "", patterns: "", depth: 4, folders: "repoRoots", exclude: [] },
  );
}

function readRule(node: JsonNode, jsonPath: string): RawRule {
  return readObject<RawRule>(
    node,
    jsonPath,
    {
      pattern: readString,
      name: readString,
      command: readString,
      args: readString,
      workingDir: readString,
      default: readBoolean,
    },
    { pattern: "", name: "", command: "", args: "", workingDir: null, default: false },
  );
}

function readRoot(node: JsonNode): RawConfig | null {
  if (node.type === "null") {
    return null;
  }
  const raw = readObject<{
    catalog: (RawEntry | null)[] | null;
    skipFolderNames: (string | null)[] | null;
    openWith: (RawRule | null)[] | null;
  }>(
    node,
    "$",
    { catalog: readList(readEntry), skipFolderNames: readList(readString), openWith: readList(readRule) },
    { catalog: [], skipFolderNames: [], openWith: [] },
  );
  return { catalog: raw.catalog ?? [], skipFolderNames: raw.skipFolderNames ?? [], openWith: raw.openWith ?? [] };
}
