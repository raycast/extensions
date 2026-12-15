import { execFile } from "child_process";
import { closeSync, existsSync, promises as fs, openSync, readFileSync, readSync, realpathSync, statSync } from "fs";
import ignore, { Ignore } from "ignore";
import { homedir, tmpdir } from "os";
import { basename, join, relative, sep } from "path";
import { DEFAULT_IGNORE, PROJECT_MARKERS, README_NAMES } from "./defaults";
import { FolderEntry, IndexMeta } from "./types";

export const INDEX_VERSION = 3;
const INDEX_FILE = "index.tsv";

export interface IndexOptions {
  roots: string[];
  maxDepth: number;
  includeHidden: boolean;
  respectGitignore: boolean;
  useZoxide: boolean;
  ignoreFile: string;
  /** Absolute folders excluded with the Exclude action; they and everything below them are dropped. */
  excluded: string[];
  /** Force the pure Node scanner even when fd is installed (tests, benchmarks). */
  forceNode?: boolean;
}

const EXTRA_PATH = ["/opt/homebrew/bin", "/usr/local/bin", `${homedir()}/.cargo/bin`, "/usr/bin", "/bin"];

export function expandHome(p: string, home = homedir()): string {
  const t = p.trim();
  if (t === "~") return home;
  if (t.startsWith("~/")) return join(home, t.slice(2));
  if (!t.startsWith("/")) return join(home, t);
  return t.replace(/\/+$/, "") || "/";
}

export function findBinary(name: string): string | undefined {
  for (const dir of [...(process.env.PATH ?? "").split(":"), ...EXTRA_PATH]) {
    if (!dir) continue;
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

function run(cmd: string, args: string[], timeoutMs = 120_000, cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 256 * 1024 * 1024, timeout: timeoutMs, cwd }, (error, stdout) => {
      // fd exits 1 when some folders are unreadable; the output is still valid.
      if (error && !stdout) reject(error);
      else resolve(stdout);
    });
  });
}

export async function ensureFile(path: string, content: string): Promise<void> {
  if (existsSync(path)) return;
  await fs.mkdir(join(path, ".."), { recursive: true });
  await fs.writeFile(path, content, "utf8");
}

// ---------- scanning ----------

/**
 * Make a literal path safe inside a gitignore rule: "app[1]" must not match "app1", "a*b" must not match "axb".
 * The rule always starts with "/", so a leading "!" or "#" cannot be misread.
 */
export function escapeGitignore(path: string): string {
  return path.replace(/[\\*?[\]]/g, "\\$&").replace(/ $/, "\\ ");
}

async function scanWithFd(fd: string, root: string, opts: IndexOptions): Promise<string[]> {
  const args = ["--type", "d", "--absolute-path", "--color", "never", "--max-depth", String(opts.maxDepth)];
  args.push("--ignore-file", opts.ignoreFile);
  // Excluded folders under this root become anchored rules in a per-root ignore file, so fd never walks them
  // and they don't leak to other roots (fd runs inside the root, which anchored rules are relative to).
  const anchored = opts.excluded
    .filter((ex) => ex !== root && ex.startsWith(root.endsWith("/") ? root : root + "/"))
    .map((ex) => `/${escapeGitignore(ex.slice(root.length).replace(/^\/+/, ""))}/`);
  let excludeFile: string | undefined;
  if (anchored.length) {
    excludeFile = join(
      tmpdir(),
      `folder-jump-exclude-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    await fs.writeFile(excludeFile, anchored.join("\n") + "\n", "utf8");
    args.push("--ignore-file", excludeFile);
  }
  if (opts.includeHidden) args.push("--hidden");
  // Keep .ignore/.fdignore files active; only turn off .gitignore when asked to.
  if (!opts.respectGitignore) args.push("--no-ignore-vcs");
  args.push(".", root);
  // Anchored rules ("/Library/") in --ignore-file are relative to fd's working directory, so run fd inside the root.
  let out: string;
  try {
    out = await run(fd, args, 120_000, root);
  } finally {
    if (excludeFile) await fs.rm(excludeFile, { force: true });
  }
  // fd prints resolved paths; map them back onto the root as the user wrote it (e.g. /var → /private/var symlinks).
  let real = root;
  try {
    real = realpathSync(root);
  } catch {
    // keep root as is
  }
  return out
    .split("\n")
    .filter(Boolean)
    .map((p) => p.replace(/\/+$/, ""))
    .map((p) => (real !== root && (p === real || p.startsWith(real + "/")) ? root + p.slice(real.length) : p));
}

interface Rule {
  base: string;
  ig: Ignore;
}

function loadRules(dir: string, names: string[]): Ignore | undefined {
  let ig: Ignore | undefined;
  for (const name of names) {
    const file = join(dir, name);
    if (!existsSync(file)) continue;
    try {
      ig = (ig ?? ignore()).add(readFileSync(file, "utf8"));
    } catch {
      // unreadable ignore file: skip it
    }
  }
  return ig;
}

/**
 * Apply rules from the outermost ignore file to the innermost, like git and fd:
 * a deeper "!cache/" re-includes what an outer "cache/" excluded.
 */
function isIgnored(rules: Rule[], full: string): boolean {
  let ignored = false;
  for (const r of rules) {
    const rel = relative(r.base, full).split(sep).join("/");
    if (rel === "" || rel.startsWith("..")) continue;
    const res = r.ig.test(`${rel}/`);
    if (res.ignored) ignored = true;
    else if (res.unignored) ignored = false;
  }
  return ignored;
}

/** Pure Node scanner with the same ignore semantics as the fd path. Used when fd is not installed. */
async function scanWithNode(root: string, opts: IndexOptions): Promise<string[]> {
  const globalRule: Rule = { base: root, ig: ignore().add(readFileSync(opts.ignoreFile, "utf8")) };
  const localNames = opts.respectGitignore ? [".gitignore", ".ignore", ".fdignore"] : [".ignore", ".fdignore"];
  const out: string[] = [];
  const queue: { dir: string; depth: number; rules: Rule[] }[] = [{ dir: root, depth: 0, rules: [globalRule] }];
  while (queue.length) {
    const { dir, depth, rules } = queue.shift()!;
    const local = loadRules(dir, localNames);
    const active = local ? [...rules, { base: dir, ig: local }] : rules;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue; // symlinks are skipped, like fd's default
      if (!opts.includeHidden && e.name.startsWith(".")) continue;
      const full = join(dir, e.name);
      if (isExcluded(full, opts.excluded) || isIgnored(active, full)) continue;
      out.push(full);
      if (depth + 1 < opts.maxDepth) queue.push({ dir: full, depth: depth + 1, rules: active });
    }
  }
  return out;
}

// ---------- project descriptions (semantic tier 2) ----------

/** Read at most `bytes` bytes of a regular file (large or special files never get loaded whole). */
function readHead(file: string, bytes = 6000): string {
  let fd: number | undefined;
  try {
    if (!statSync(file).isFile()) return "";
    fd = openSync(file, "r");
    const buf = Buffer.alloc(bytes);
    const n = readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString("utf8");
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function readmeSummary(dir: string): string {
  const name = README_NAMES.find((n) => existsSync(join(dir, n)));
  if (!name) return "";
  const lines = readHead(join(dir, name)).split("\n");
  const kept: string[] = [];
  let inCode = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !line || line.startsWith("<") || line.startsWith("![") || line.startsWith("[![")) continue;
    kept.push(line.replace(/[#*_`>|[\]()]/g, " "));
    if (kept.join(" ").length > 500) break;
  }
  return kept.join(" ");
}

/** Description text per source file, so results can say where a match came from ("README: bastion"). */
function manifestSources(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of ["package.json", "composer.json"]) {
    const p = join(dir, file);
    if (!existsSync(p)) continue;
    try {
      const json = JSON.parse(readHead(p, 256_000));
      const parts: string[] = [];
      for (const v of [json.name, json.description, ...(Array.isArray(json.keywords) ? json.keywords : [])]) {
        if (typeof v === "string") parts.push(v);
      }
      if (parts.length) out[file] = parts.join(" ");
    } catch {
      // invalid JSON: ignore
    }
  }
  for (const file of ["pyproject.toml", "Cargo.toml"]) {
    const text = readHead(join(dir, file), 20_000);
    const desc = text.match(/^description\s*=\s*"([^"]*)"/m);
    const kw = text.match(/^keywords\s*=\s*\[([^\]]*)\]/m);
    const parts = [desc?.[1], kw?.[1].replace(/["']/g, " ")].filter(Boolean);
    if (parts.length) out[file] = parts.join(" ");
  }
  const gitConfig = readHead(join(dir, ".git", "config"), 20_000);
  const remote = gitConfig.match(/url\s*=\s*\S*[/:]([^/\s]+?)(?:\.git)?\s*$/m);
  if (remote) out["git remote"] = remote[1];
  return out;
}

function clean(text: string, max: number): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, max);
}

/** Lower-cased description text of a project, keyed by where it came from: "README", "package.json", "git remote", … */
export function describeProject(dir: string): Record<string, string> {
  const sources: Record<string, string> = {};
  for (const [src, text] of Object.entries(manifestSources(dir))) {
    const c = clean(text, 400);
    if (c) sources[src] = c;
  }
  const readme = clean(readmeSummary(dir), 800);
  if (readme) sources["README"] = readme;
  return sources;
}

// ---------- zoxide ----------

async function zoxideScores(): Promise<Record<string, number>> {
  const zoxide = findBinary("zoxide");
  if (!zoxide) return {};
  try {
    const out = await run(zoxide, ["query", "--list", "--score"], 10_000);
    const scores: Record<string, number> = {};
    for (const line of out.split("\n")) {
      const m = line.trim().match(/^([\d.]+)\s+(.+)$/);
      if (m) scores[m[2].toLowerCase()] = Number(m[1]);
    }
    return scores;
  } catch {
    return {};
  }
}

// ---------- entries ----------

export function toEntry(path: string, isProject: boolean, home = homedir()): FolderEntry {
  const inHome = path === home || path.startsWith(home + "/");
  const display = inHome ? "~" + path.slice(home.length) : path;
  const name = basename(path);
  const depth = (inHome ? path.slice(home.length) : path).split("/").filter(Boolean).length;
  return {
    path,
    display,
    nameLower: name.toLowerCase(),
    displayLower: display.toLowerCase(),
    depth,
    hidden: path.split("/").some((seg) => seg.startsWith(".") && seg.length > 1),
    isProject,
  };
}

export function isProjectDir(dir: string): boolean {
  return PROJECT_MARKERS.some((m) => existsSync(join(dir, m)));
}

export interface BuiltIndex {
  meta: IndexMeta;
  paths: string[];
  projectFlags: boolean[];
}

/** Everything that changes which folders are indexed; a saved index built with a different signature is rebuilt. */
export function optionsSignature(opts: IndexOptions): string {
  let ignoreMtime = 0;
  try {
    ignoreMtime = statSync(opts.ignoreFile).mtimeMs;
  } catch {
    // no ignore file yet
  }
  const { roots, maxDepth, includeHidden, respectGitignore, useZoxide, excluded } = opts;
  return JSON.stringify({ roots, maxDepth, includeHidden, respectGitignore, useZoxide, excluded, ignoreMtime });
}

export function isExcluded(path: string, excluded: string[]): boolean {
  return excluded.some((ex) => path === ex || path.startsWith(ex + "/"));
}

export async function buildIndex(opts: IndexOptions): Promise<BuiltIndex> {
  const started = Date.now();
  await ensureFile(opts.ignoreFile, DEFAULT_IGNORE);
  const fd = opts.forceNode ? undefined : findBinary("fd");
  const all = new Set<string>();
  for (const root of opts.roots) {
    if (!existsSync(root)) continue;
    const found = fd ? await scanWithFd(fd, root, opts) : await scanWithNode(root, opts);
    for (const p of found) if (!isExcluded(p, opts.excluded)) all.add(p);
  }
  const paths = [...all].sort();
  const projectFlags = paths.map(isProjectDir);
  const projects: Record<string, Record<string, string>> = {};
  paths.forEach((p, i) => {
    if (projectFlags[i]) projects[p] = describeProject(p);
  });
  const meta: IndexMeta = {
    version: INDEX_VERSION,
    builtAt: Date.now(),
    durationMs: 0,
    method: fd ? "fd" : "node",
    roots: opts.roots,
    signature: optionsSignature(opts),
    count: paths.length,
    projects,
    zoxide: opts.useZoxide ? await zoxideScores() : {},
  };
  meta.durationMs = Date.now() - started;
  return { meta, paths, projectFlags };
}

// ---------- persistence ----------

/**
 * The index is one file: a JSON metadata line, then one folder per line ("path" or "path\tp" for projects).
 * It is written to a uniquely named temp file and renamed into place, so concurrent rebuilds never
 * mix halves of two builds and never rename each other's temp files.
 */
export async function saveIndex(dir: string, built: BuiltIndex): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const lines = built.paths.map((p, i) => (built.projectFlags[i] ? `${p}\tp` : p));
  const tmp = join(dir, `${INDEX_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  await fs.writeFile(tmp, [JSON.stringify(built.meta), ...lines].join("\n"), "utf8");
  await fs.rename(tmp, join(dir, INDEX_FILE));
  // Files from the 1.x index format.
  await Promise.all(["folders.tsv", "meta.json"].map((f) => fs.rm(join(dir, f), { force: true })));
}

export async function loadIndex(
  dir: string,
  home = homedir(),
): Promise<{ meta: IndexMeta; entries: FolderEntry[] } | undefined> {
  let text: string;
  try {
    text = await fs.readFile(join(dir, INDEX_FILE), "utf8");
  } catch {
    return undefined; // not built yet
  }
  const nl = text.indexOf("\n");
  const meta = JSON.parse(nl === -1 ? text : text.slice(0, nl)) as IndexMeta;
  if (meta.version !== INDEX_VERSION) return undefined;
  const entries: FolderEntry[] = [];
  if (nl !== -1) {
    for (const line of text.slice(nl + 1).split("\n")) {
      if (!line) continue;
      const tab = line.indexOf("\t");
      entries.push(tab === -1 ? toEntry(line, false, home) : toEntry(line.slice(0, tab), true, home));
    }
  }
  return { meta, entries };
}

/** Drop a folder (and everything below it) from the saved index without rescanning. */
export async function removeFromIndex(dir: string, path: string, home = homedir()): Promise<void> {
  const loaded = await loadIndex(dir, home);
  if (!loaded) return;
  const kept = loaded.entries.filter((e) => !isExcluded(e.path, [path]));
  const projects = Object.fromEntries(Object.entries(loaded.meta.projects).filter(([p]) => !isExcluded(p, [path])));
  await saveIndex(dir, {
    meta: { ...loaded.meta, projects, count: kept.length },
    paths: kept.map((e) => e.path),
    projectFlags: kept.map((e) => e.isProject),
  });
}
