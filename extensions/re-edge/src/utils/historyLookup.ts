import { existsSync } from "fs";
import { executeSQL } from "@raycast/utils";
import { getHistoryDbPath } from "./pathUtils";
import { listEdgeProfileIds } from "./snss";

interface UrlRow {
  title: string;
  url: string;
}

const escapeSql = (value: string) => value.replace(/'/g, "''");

/**
 * Looks up the most recently visited URL for each tab title across Edge's History SQLite DBs.
 * Because Edge locks active Session_* files while running on Windows, querying a snapshot of
 * History lets us enrich background UIA tabs with their real URLs and favicons.
 */
export async function lookupUrlsByTitles(titles: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniqueTitles = [...new Set(titles.map((t) => t.trim()).filter(Boolean))];
  if (uniqueTitles.length === 0) return result;

  const inList = uniqueTitles.map((t) => `'${escapeSql(t)}'`).join(", ");
  const query = `SELECT title, url FROM urls WHERE title IN (${inList}) ORDER BY last_visit_time DESC LIMIT 300;`;

  for (const profile of listEdgeProfileIds()) {
    const dbPath = getHistoryDbPath(profile);
    if (!existsSync(dbPath)) continue;

    try {
      const rows = await executeSQL<UrlRow>(dbPath, query);
      for (const row of rows) {
        const key = row.title?.trim().toLowerCase();
        if (key && row.url && !result.has(key)) {
          result.set(key, row.url);
        }
      }
    } catch {
      // Non-fatal enrichment; continue cleanly
    }
  }

  return result;
}
