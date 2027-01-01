export interface RecentSearch {
  query: string;
  timestamp: number;
}

const LIMIT = 20;

/**
 * Every pause while typing runs a search. `typed` is the query saved earlier in the same typing
 * session: a longer version replaces it, and a shorter one (backspacing) is not saved.
 */
export function addRecent(recents: RecentSearch[], query: string, typed?: string): RecentSearch[] {
  const lower = query.toLowerCase();
  const previous = typed?.toLowerCase();
  if (previous && isShortened(query, previous)) return recents;
  const others = recents.filter((r) => {
    const other = r.query.toLowerCase();
    return other !== lower && !(other === previous && lower.startsWith(other));
  });
  return [{ query, timestamp: Date.now() }, ...others].slice(0, LIMIT);
}

export function isShortened(query: string, previous: string) {
  const [shorter, longer] = [query.toLowerCase(), previous.toLowerCase()];
  return shorter !== longer && longer.startsWith(shorter);
}
