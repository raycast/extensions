import { homedir } from "node:os";
import { join } from "node:path";

export type Visit = { url: string; title: string; visited: number };

export function historyPath(sidebar: { space: number; space_profiles?: Record<number, number> }) {
  const profile = sidebar.space_profiles?.[sidebar.space];
  if (!Number.isSafeInteger(sidebar.space) || (profile != null && !Number.isSafeInteger(profile))) {
    throw new Error("Unknown Ask profile");
  }
  return join(homedir(), "Library/Application Support/AskBrowser", profile == null ? "Default" : `Profile-${profile}`, "History");
}

export async function searchHistory(
  path: string,
  query: string,
  options: {
    readRows?: (path: string, sql: string) => Promise<Visit[]>;
    signal?: AbortSignal;
  } = {},
): Promise<Visit[]> {
  const executeSQL = options.readRows ?? (await import("@raycast/utils")).executeSQL<Visit>;
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  // SQLite can rule out ASCII misses. Keep every non-ASCII candidate for JS case folding.
  const text = "(coalesce(title,'') || ' ' || url)";
  const matches = terms.slice(0, 32).map(term =>
    `instr(lower(${text}), CAST(X'${Buffer.from(term).toString("hex")}' AS TEXT)) > 0`
  );
  const filter = terms.length
    ? `AND (length(CAST(${text} AS BLOB)) != length(${text}) OR (${matches.join(" AND ")}))`
    : "";
  const visits: Visit[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    options.signal?.throwIfAborted();
    const rows = await executeSQL(path, `SELECT url, coalesce(title,'') AS title,
      last_visit_time / 1000 - 11644473600000 AS visited
      FROM urls WHERE hidden = 0 AND last_visit_time > 0 AND (url LIKE 'https://%' OR url LIKE 'http://%')
      ${filter} ORDER BY last_visit_time DESC, rowid DESC LIMIT ${pageSize} OFFSET ${offset}`);
    for (const row of rows) {
      const value = (row.title + " " + row.url).toLowerCase();
      if (terms.every(term => value.includes(term))) visits.push(row);
      if (visits.length === 200) return visits;
    }
    if (rows.length < pageSize) return visits;
  }
}
