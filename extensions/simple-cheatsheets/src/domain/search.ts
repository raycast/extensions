import type { Cheatsheet } from "./types";

interface SearchIndexEntry {
  record: Cheatsheet;
  normalizedTitle: string;
  normalizedDescription: string;
  normalizedCategory: string;
  normalizedMarkdown: string;
}

export interface CheatsheetSearchIndex {
  entries: SearchIndexEntry[];
}

function normalizeForSearch(value: string): string {
  return value.normalize("NFC").toLowerCase();
}

export function createCheatsheetSearchIndex(records: readonly Cheatsheet[]): CheatsheetSearchIndex {
  return {
    entries: records.map((record) => ({
      record,
      normalizedTitle: normalizeForSearch(record.title),
      normalizedDescription: normalizeForSearch(record.description),
      normalizedCategory: normalizeForSearch(record.category),
      normalizedMarkdown: normalizeForSearch(record.markdown),
    })),
  };
}

export function searchCheatsheets(index: CheatsheetSearchIndex, query: string): Cheatsheet[] {
  const normalizedQuery = normalizeForSearch(query).trim();

  if (!normalizedQuery) {
    return index.entries.map((entry) => entry.record).sort(compareByUpdatedAt);
  }

  const tokens = normalizedQuery.split(/\s+/u);

  return index.entries
    .map((entry) => ({ entry, rank: rankEntry(entry, normalizedQuery, tokens) }))
    .filter((match): match is { entry: SearchIndexEntry; rank: number } => match.rank !== null)
    .sort((left, right) => left.rank - right.rank || compareByUpdatedAt(left.entry.record, right.entry.record))
    .map((match) => match.entry.record);
}

function rankEntry(entry: SearchIndexEntry, query: string, tokens: string[]): number | null {
  if (entry.normalizedTitle === query) {
    return 0;
  }
  if (entry.normalizedTitle.startsWith(query)) {
    return 1;
  }
  if (entry.normalizedTitle.includes(query)) {
    return 2;
  }

  let worstTokenRank: number | null = null;

  for (const token of tokens) {
    const tokenRank = rankToken(entry, token);
    if (tokenRank === null) {
      return null;
    }
    worstTokenRank = worstTokenRank === null ? tokenRank : Math.max(worstTokenRank, tokenRank);
  }

  return worstTokenRank;
}

function rankToken(entry: SearchIndexEntry, token: string): number | null {
  if (entry.normalizedTitle.includes(token)) {
    return 2;
  }
  if (entry.normalizedCategory.includes(token)) {
    return 3;
  }
  if (entry.normalizedDescription.includes(token)) {
    return 4;
  }
  if (entry.normalizedMarkdown.includes(token)) {
    return 5;
  }
  return null;
}

function compareByUpdatedAt(left: Cheatsheet, right: Cheatsheet): number {
  const byTimestamp = Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
  return byTimestamp || left.id.localeCompare(right.id);
}
