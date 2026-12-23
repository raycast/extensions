export interface RecentSearch {
  query: string;
  timestamp: number;
}

const LIMIT = 20;

/**
 * Every pause while typing runs a search. To save one entry per edit, a longer version of the
 * newest entry replaces it, and a shorter one (backspacing) is not saved.
 */
export function addRecent(recents: RecentSearch[], query: string): RecentSearch[] {
  const lower = query.toLowerCase();
  const newest = recents[0]?.query.toLowerCase();
  if (newest && newest !== lower && newest.startsWith(lower)) return recents;
  const others = recents.filter((r, index) => {
    const other = r.query.toLowerCase();
    return other !== lower && !(index === 0 && lower.startsWith(other));
  });
  return [{ query, timestamp: Date.now() }, ...others].slice(0, LIMIT);
}
