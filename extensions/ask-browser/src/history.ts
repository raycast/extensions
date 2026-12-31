import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

export type Visit = { url: string; title: string; visited: number };

export function historyPath(sidebar: { space: number; space_profiles?: Record<number, number> }) {
  const profile = sidebar.space_profiles?.[sidebar.space];
  if (!Number.isSafeInteger(sidebar.space) || (profile != null && !Number.isSafeInteger(profile))) {
    throw new Error("Unknown Ask profile");
  }
  return join(homedir(), "Library/Application Support/AskBrowser", profile == null ? "Default" : `Profile-${profile}`, "History");
}

export async function searchHistory(path: string, query: string): Promise<Visit[]> {
  // Chromium locks the live database. Read a short-lived, read-only snapshot.
  const uri = pathToFileURL(path).href + "?immutable=1";
  const terms = query.trim().split(/\s+/).filter(Boolean).slice(0, 32);
  const filters = terms.map(term => {
    const hex = Buffer.from(term).toString("hex");
    return `AND instr(lower(coalesce(title,'') || ' ' || url), lower(CAST(X'${hex}' AS TEXT))) > 0`;
  });
  const sql = `SELECT url, coalesce(title,'') AS title, last_visit_time / 1000 - 11644473600000 AS visited
    FROM urls WHERE hidden = 0 AND last_visit_time > 0 AND (url LIKE 'https://%' OR url LIKE 'http://%')
    ${filters.join(" ")} ORDER BY last_visit_time DESC LIMIT 200`;
  const { stdout } = await promisify(execFile)("/usr/bin/sqlite3", ["-readonly", "-json", uri, sql],
    { timeout: 5000, maxBuffer: 8 * 1024 * 1024 });
  return stdout.trim() ? JSON.parse(stdout) : [];
}
