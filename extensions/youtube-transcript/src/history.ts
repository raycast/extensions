// No Raycast imports, so the tests can run this file directly in Node.

export type HistoryEntry = { id: string; title: string; channel: string; openedAt: number };

const MAX_ENTRIES = 200;

/** Puts the entry first, replacing any older one for the same video. */
export function addEntry(entries: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [entry, ...entries.filter(({ id }) => id !== entry.id)].slice(0, MAX_ENTRIES);
}

/** Keeps entries whose title or channel contains every word, in any order. */
export function searchEntries(entries: HistoryEntry[], query: string): HistoryEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(({ title, channel }) => {
    const text = `${title} ${channel}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
