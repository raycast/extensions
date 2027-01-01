export const escapeLike = (term: string) => term.replace(/'/g, "''").replace(/[\\%_]/g, "\\$&");

// Chromium counts microseconds since 1601, which overflows JavaScript numbers. Roar records its own roar:// pages.
export const CHROMIUM_HISTORY_QUERY = `SELECT url, IFNULL(title, '') AS title, visit_count, typed_count,
    last_visit_time / 1000 - 11644473600000 AS last_visit_ms
  FROM urls WHERE hidden = 0 AND url NOT LIKE 'roar://%' ORDER BY visit_count DESC;`;
