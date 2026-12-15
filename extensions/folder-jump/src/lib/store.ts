import { existsSync, promises as fs, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { DEFAULT_EXCLUDED, DEFAULT_KEYWORDS } from "./defaults";
import { normalizeQuery } from "./fuzzy";
import { ensureFile, expandHome } from "./indexer";
import { UsageState } from "./types";

/** User-editable files live in ~/.config/folder-jump so they are easy to find, back up and sync. */
export const CONFIG_DIR = join(homedir(), ".config", "folder-jump");
export const IGNORE_FILE = join(CONFIG_DIR, "ignore");
export const KEYWORDS_FILE = join(CONFIG_DIR, "keywords");
export const EXCLUDED_FILE = join(CONFIG_DIR, "excluded");

const MAX_HISTORY = 500;
const MAX_LEARNED_QUERIES = 500;

/** Parse "keyword  path" lines. Lines starting with # are comments. */
export function parseKeywords(text: string, home = homedir()): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(\S+)\s+(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const path = expandHome(m[2], home);
    const list = map.get(key) ?? [];
    if (!list.includes(path)) list.push(path);
    map.set(key, list);
  }
  return map;
}

export async function loadKeywords(): Promise<Map<string, string[]>> {
  await ensureFile(KEYWORDS_FILE, DEFAULT_KEYWORDS);
  try {
    return parseKeywords(readFileSync(KEYWORDS_FILE, "utf8"));
  } catch {
    return new Map();
  }
}

export async function addKeyword(keyword: string, path: string): Promise<void> {
  await ensureFile(KEYWORDS_FILE, DEFAULT_KEYWORDS);
  const home = homedir();
  const shown = path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
  const text = await fs.readFile(KEYWORDS_FILE, "utf8");
  const sepNl = text.endsWith("\n") ? "" : "\n";
  await fs.appendFile(KEYWORDS_FILE, `${sepNl}${keyword.trim().toLowerCase()}\t${shown}\n`, "utf8");
}

/** Folders hidden with the Exclude action: one absolute or ~ path per line, applied only to that exact folder tree. */
export function loadExcluded(home = homedir()): string[] {
  try {
    return readFileSync(EXCLUDED_FILE, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => expandHome(l, home));
  } catch {
    return [];
  }
}

export async function addExcluded(path: string): Promise<void> {
  await ensureFile(EXCLUDED_FILE, DEFAULT_EXCLUDED);
  const home = homedir();
  const shown = path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
  const text = await fs.readFile(EXCLUDED_FILE, "utf8");
  if (text.split("\n").some((l) => l.trim() === shown)) return;
  const sepNl = text === "" || text.endsWith("\n") ? "" : "\n";
  await fs.appendFile(EXCLUDED_FILE, `${sepNl}${shown}\n`, "utf8");
}

// ---------- usage (history + learned picks), stored in the extension support folder ----------

export function emptyUsage(): UsageState {
  return { history: {}, learned: {} };
}

export async function loadUsage(dir: string): Promise<UsageState> {
  try {
    const parsed = JSON.parse(await fs.readFile(join(dir, "usage.json"), "utf8")) as UsageState;
    return { history: parsed.history ?? {}, learned: parsed.learned ?? {} };
  } catch {
    return emptyUsage();
  }
}

/** Record that `path` was opened, and — when there was a query — that this query led to it. */
export function recordPick(usage: UsageState, path: string, query: string, now = Date.now()): UsageState {
  const history = { ...usage.history };
  const prev = history[path];
  history[path] = [(prev?.[0] ?? 0) + 1, now];
  const learned = { ...usage.learned };
  const q = normalizeQuery(query);
  if (q) learned[q] = { ...(learned[q] ?? {}), [path]: (learned[q]?.[path] ?? 0) + 1 };
  return { history: trimHistory(history), learned: trimLearned(learned) };
}

function trimHistory(history: UsageState["history"]): UsageState["history"] {
  const keys = Object.keys(history);
  if (keys.length <= MAX_HISTORY) return history;
  const kept = keys.sort((a, b) => history[b][1] - history[a][1]).slice(0, MAX_HISTORY);
  return Object.fromEntries(kept.map((k) => [k, history[k]]));
}

function trimLearned(learned: UsageState["learned"]): UsageState["learned"] {
  const keys = Object.keys(learned);
  if (keys.length <= MAX_LEARNED_QUERIES) return learned;
  const total = (k: string) => Object.values(learned[k]).reduce((a, b) => a + b, 0);
  const kept = keys.sort((a, b) => total(b) - total(a)).slice(0, MAX_LEARNED_QUERIES);
  return Object.fromEntries(kept.map((k) => [k, learned[k]]));
}

export async function saveUsage(dir: string, usage: UsageState): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const tmp = join(dir, "usage.json.tmp");
  await fs.writeFile(tmp, JSON.stringify(usage), "utf8");
  await fs.rename(tmp, join(dir, "usage.json"));
}

/** Drop history entries whose folder no longer exists. */
export function pruneMissing(usage: UsageState): UsageState {
  const history = Object.fromEntries(Object.entries(usage.history).filter(([p]) => existsSync(p)));
  return { ...usage, history };
}
