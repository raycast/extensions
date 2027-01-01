import { SearchResultGroup, SearchType } from "./types";

export interface ParsedAutoCompleteEntry {
  query: string;
  description: string;
  meaning?: string;
  reading?: string;
  group?: SearchResultGroup;
}

function extractFirstString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0].trim();
  }
  return "";
}

function parseDictGroup(
  rows: unknown,
  searchType: "KOKO" | "KOEN" | "SIKO",
  group: SearchResultGroup,
): ParsedAutoCompleteEntry[] {
  if (!Array.isArray(rows)) {
    return [];
  }

  const parsed: ParsedAutoCompleteEntry[] = [];

  for (const row of rows) {
    if (!Array.isArray(row)) {
      continue;
    }

    const query = extractFirstString(row[0]);
    if (!query) {
      continue;
    }

    if (searchType === "KOKO") {
      const meaning = extractFirstString(row[1]);
      parsed.push({
        query,
        description: meaning,
        meaning: meaning || undefined,
        group,
      });
    } else if (searchType === "KOEN") {
      const meaning = extractFirstString(row[2]);
      parsed.push({
        query,
        description: meaning,
        meaning: meaning || undefined,
        group,
      });
    } else {
      const reading = extractFirstString(row[1]);
      const meaning = extractFirstString(row[3]);
      const description = reading && meaning ? `${reading}: ${meaning}` : reading || meaning;
      parsed.push({
        query,
        description,
        reading: reading || undefined,
        meaning: meaning || undefined,
        group,
      });
    }
  }

  return parsed;
}

export function parseAutoCompleteResponse(json: unknown, searchType: SearchType): ParsedAutoCompleteEntry[] {
  if (!json || typeof json !== "object" || !("items" in json)) {
    return [];
  }

  const items = (json as { items?: unknown }).items;
  if (!Array.isArray(items)) {
    return [];
  }

  if (searchType === "KOKO" || searchType === "KOEN" || searchType === "SIKO") {
    const primary = parseDictGroup(items[0], searchType, "match");
    const related = parseDictGroup(items[1], searchType, "related");
    return [...primary, ...related];
  }

  if (searchType === "SHOPPING") {
    const rows = items[1];
    if (!Array.isArray(rows)) {
      return [];
    }
    const parsed: ParsedAutoCompleteEntry[] = [];
    for (const row of rows) {
      if (!Array.isArray(row)) {
        continue;
      }
      const query = extractFirstString(row[0]);
      if (!query) {
        continue;
      }
      parsed.push({
        query,
        description: `Search Naver Shopping for '${query}'`,
      });
    }
    return parsed;
  }

  const rows = items[0];
  if (!Array.isArray(rows)) {
    return [];
  }
  const parsed: ParsedAutoCompleteEntry[] = [];
  for (const row of rows) {
    if (!Array.isArray(row)) {
      continue;
    }
    const query = extractFirstString(row[0]);
    if (!query) {
      continue;
    }
    parsed.push({
      query,
      description: `Search Naver for '${query}'`,
    });
  }
  return parsed;
}
