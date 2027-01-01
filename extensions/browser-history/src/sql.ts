import { pathToFileURL } from "url";

export const escapeLike = (term: string) => term.replace(/'/g, "''").replace(/[\\%_]/g, "\\$&");

const MAX_HISTORY_ROWS = 20_000;

// Chromium counts microseconds since 1601, which overflows JavaScript numbers. Roar records its own roar:// pages.
export const CHROMIUM_HISTORY_QUERY = `SELECT url, IFNULL(title, '') AS title, visit_count, typed_count,
    last_visit_time / 1000 - 11644473600000 AS last_visit_ms
  FROM urls WHERE id IN (SELECT id FROM urls WHERE hidden = 0 AND url NOT LIKE 'roar://%'
    ORDER BY last_visit_time DESC LIMIT ${MAX_HISTORY_ROWS})
  ORDER BY visit_count DESC, id;`;

// useSQL checks that the file exists: a URL object passes, a "file:...?immutable=1" string does not.
export function ignoringLock(databasePath: string): string {
  const url = pathToFileURL(databasePath);
  url.searchParams.set("immutable", "1");
  return url as unknown as string;
}
