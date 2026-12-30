export const escapeLike = (term: string) => term.replace(/'/g, "''").replace(/[\\%_]/g, "\\$&");

const contains = (column: string, term: string) => `${column} LIKE '%${escapeLike(term)}%' ESCAPE '\\'`;

/** LIKE ignores case for ASCII letters only, so "яндекс" needs its other spellings to find "Яндекс". */
function caseVariants(term: string): string[] {
  if (/^\p{ASCII}*$/u.test(term)) return [term];
  const lowerCase = term.toLowerCase();
  return [...new Set([term, lowerCase, lowerCase[0].toUpperCase() + lowerCase.slice(1), term.toUpperCase()])];
}

/** Broad selection of history rows for the search text; the exact order is decided by the ranking. */
export function candidatesQuery(searchText: string): string {
  const conditions = searchText
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => [contains("url", term), ...caseVariants(term).map((variant) => contains("title", variant))])
    .map((alternatives) => `AND (${alternatives.join(" OR ")})`);
  // Chromium counts microseconds since 1601, which overflows JavaScript numbers. Roar records its own roar:// pages.
  return `SELECT url, title, visit_count, typed_count, last_visit_time / 1000 - 11644473600000 AS last_visit_ms
    FROM urls WHERE hidden = 0 AND url NOT LIKE 'roar://%' ${conditions.join(" ")} ORDER BY visit_count DESC LIMIT 500;`;
}
