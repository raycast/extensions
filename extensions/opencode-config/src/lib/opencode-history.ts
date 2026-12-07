import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

/**
 * Folders the user has run OpenCode in, read from OpenCode's own session database. The database
 * is opened read-only with the `sqlite3` tool that ships with macOS; when anything is missing
 * (no database, a different layout in another OpenCode version) the list is simply empty.
 */

export interface RecentProject {
  dir: string;
  /** Top-level sessions started in this folder. */
  sessions: number;
  /** Last activity, in milliseconds since the epoch. */
  lastUsed: number;
}

const run = promisify(execFile);

/** Newer OpenCode versions keep sessions in `session_v2`, older ones in `session`. */
const SESSION_TABLES = ["session_v2", "session"];

export function opencodeDataDir(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): string {
  return path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "opencode");
}

/** Combines rows from both tables: the same session can appear in each, so counts aren't added. */
export function mergeRecent(rows: RecentProject[]): RecentProject[] {
  const byDir = new Map<string, RecentProject>();
  for (const row of rows) {
    if (typeof row.dir !== "string" || !row.dir) continue;
    const seen = byDir.get(row.dir);
    byDir.set(row.dir, {
      dir: row.dir,
      sessions: Math.max(seen?.sessions ?? 0, Number(row.sessions) || 0),
      lastUsed: Math.max(seen?.lastUsed ?? 0, Number(row.lastUsed) || 0),
    });
  }
  return [...byDir.values()].sort((a, b) => b.lastUsed - a.lastUsed);
}

/**
 * Leaves out folders that aren't projects: the file system root, the home folder (sessions
 * started there use the global config) and anything inside the excluded folders, such as the
 * global config folder itself.
 */
export function projectFolders(recent: RecentProject[], home: string, exclude: string[] = []): RecentProject[] {
  const inside = (dir: string, parent: string) => dir === parent || dir.startsWith(parent + path.sep);
  return recent.filter(
    ({ dir }) =>
      path.isAbsolute(dir) && dir !== path.parse(dir).root && dir !== home && !exclude.some((e) => inside(dir, e)),
  );
}

async function queryTable(sqlite: string, db: string, table: string): Promise<RecentProject[]> {
  const sql =
    `select directory as dir, count(*) as sessions, max(time_updated) as lastUsed ` +
    `from ${table} where parent_id is null group by directory`;
  try {
    const { stdout } = await run(sqlite, ["-readonly", "-json", db, sql], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout.trim() ? (JSON.parse(stdout) as RecentProject[]) : [];
  } catch (error) {
    // Expected for the table an OpenCode version doesn't have; anything else is worth seeing.
    if (!String((error as Error).message).includes("no such table")) {
      console.warn(`Couldn't read OpenCode sessions from ${table}:`, (error as Error).message);
    }
    return [];
  }
}

async function isA(p: string, kind: "file" | "dir"): Promise<boolean> {
  try {
    const stat = await fs.stat(p);
    return kind === "file" ? stat.isFile() : stat.isDirectory();
  } catch {
    return false;
  }
}

export interface RecentOptions {
  dataDir?: string;
  home?: string;
  exclude?: string[];
  sqlite?: string;
  limit?: number;
}

export async function recentProjects(options: RecentOptions = {}): Promise<RecentProject[]> {
  const home = options.home ?? os.homedir();
  const db = path.join(options.dataDir ?? opencodeDataDir(process.env, home), "opencode.db");
  if (!(await isA(db, "file"))) return [];
  const sqlite = options.sqlite ?? "/usr/bin/sqlite3";
  const rows = (await Promise.all(SESSION_TABLES.map((t) => queryTable(sqlite, db, t)))).flat();
  const candidates = projectFolders(mergeRecent(rows), home, options.exclude);
  // Folders that were deleted, or are on a disconnected drive, are left out.
  const exists = await Promise.all(candidates.map((r) => isA(r.dir, "dir")));
  return candidates.filter((_, i) => exists[i]).slice(0, options.limit ?? 100);
}
