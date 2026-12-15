import { execFile } from "child_process";
import { copyFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";
import { getUserDataDir } from "./browser";
import { listProfiles } from "./profiles";

const execFileAsync = promisify(execFile);

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  profile: string;
  lastVisit: Date;
}

/** Chrome stores times as microseconds since 1601-01-01. */
function fromChromeTime(microseconds: number): Date {
  return new Date(microseconds / 1000 - 11644473600000);
}

function sqlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Searches browsing history of every profile, newest first. Every word must match the title or URL.
 * The database is copied first because the browser keeps it locked while running.
 */
export async function searchHistory(query: string, limit = 25): Promise<HistoryEntry[]> {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }

  const conditions = words
    .map((word) => {
      const pattern = sqlQuote(`%${word}%`);
      return `(title LIKE ${pattern} OR url LIKE ${pattern})`;
    })
    .join(" AND ");
  const sql = `SELECT id, title, url, last_visit_time FROM urls WHERE ${conditions} AND url LIKE 'http%' ORDER BY last_visit_time DESC LIMIT ${limit};`;

  const entries: HistoryEntry[] = [];
  for (const profile of await listProfiles()) {
    const copy = join(tmpdir(), `chrome-actions-history-${process.pid}-${profile.dir.replace(/\W/g, "_")}.db`);
    try {
      await copyFile(join(getUserDataDir(), profile.dir, "History"), copy);
      const { stdout } = await execFileAsync("/usr/bin/sqlite3", ["-json", copy, sql]);
      const rows = stdout.trim() ? (JSON.parse(stdout) as Record<string, string | number>[]) : [];
      for (const row of rows) {
        entries.push({
          id: `${profile.dir}:${row.id}`,
          title: String(row.title || row.url),
          url: String(row.url),
          profile: profile.name,
          lastVisit: fromChromeTime(Number(row.last_visit_time)),
        });
      }
    } catch {
      // The profile has no history database or it could not be read.
    } finally {
      await rm(copy, { force: true });
    }
  }

  const seen = new Set<string>();
  return entries
    .sort((a, b) => b.lastVisit.getTime() - a.lastVisit.getTime())
    .filter((entry) => {
      if (seen.has(entry.url)) {
        return false;
      }
      seen.add(entry.url);
      return true;
    })
    .slice(0, limit);
}
