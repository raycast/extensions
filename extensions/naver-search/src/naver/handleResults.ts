import { randomUUID } from "node:crypto";
import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { parseAutoCompleteResponse } from "./parser";
import { HISTORY_KEY, NaverSearchPreferences, SearchResult, SearchType, SearchTypeDict } from "./types";

export async function getSearchHistory(): Promise<SearchResult[]> {
  const { rememberSearchHistory } = getPreferenceValues<NaverSearchPreferences>();

  if (!rememberSearchHistory) {
    return [];
  }

  const historyString = await LocalStorage.getItem<string>(HISTORY_KEY);

  if (!historyString) {
    return [];
  }

  try {
    const items: unknown = JSON.parse(historyString);
    return Array.isArray(items) ? (items as SearchResult[]) : [];
  } catch {
    return [];
  }
}

export function getStaticResult(searchText: string, searchType: SearchType): SearchResult[] {
  const trimmed = searchText.trim();
  if (!trimmed) {
    return [];
  }

  const searchTypeObj = SearchTypeDict[searchType];
  return [
    {
      id: randomUUID(),
      query: trimmed,
      description: `Search ${searchTypeObj.name} for '${trimmed}'`,
      url: `${searchTypeObj.baseURL}${encodeURIComponent(trimmed)}`,
    },
  ];
}

export async function getAutoSearchResults(
  searchText: string,
  searchType: SearchType,
  signal: AbortSignal,
): Promise<SearchResult[]> {
  const trimmed = searchText.trim();
  if (!trimmed) {
    return [];
  }

  const searchTypeObj = SearchTypeDict[searchType];
  const response = await fetch(`${searchTypeObj.searchURL}${encodeURIComponent(trimmed)}`, {
    method: "GET",
    signal,
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
  }

  const json: unknown = await response.json();
  const parsedEntries = parseAutoCompleteResponse(json, searchType);

  return parsedEntries.map((entry) => ({
    id: randomUUID(),
    query: entry.query,
    description: entry.description,
    meaning: entry.meaning,
    reading: entry.reading,
    group: entry.group,
    url: `${searchTypeObj.baseURL}${encodeURIComponent(entry.query)}`,
  }));
}
