import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { nanoid } from "nanoid";
import { Preferences, SearchResult } from "./types";
import fetch from "node-fetch";

export async function getSearchHistory(): Promise<SearchResult[]> {
  const { rememberSearchHistory } = getPreferenceValues<Preferences>();

  if (!rememberSearchHistory) {
    return [];
  }

  const historyString = (await LocalStorage.getItem("history")) as string;

  if (historyString === undefined) {
    return [];
  }

  const items: SearchResult[] = JSON.parse(historyString);
  return items;
}

export function getStaticResult(searchText: string): SearchResult[] {
  if (!searchText) {
    return [];
  }

  const result: SearchResult[] = [
    {
      id: nanoid(),
      query: searchText,
      description: `Search Bing for '${searchText}'`,
      url: `https://www.bing.com/search?q=${encodeURIComponent(searchText)}`,
    },
  ];

  return result;
}

export async function getAutoSearchResults(searchText: string, signal: any): Promise<SearchResult[]> {
  const response = await fetch(`https://www.bing.com/asjson.aspx?query=${encodeURIComponent(searchText)}`, {
    method: "get",
    signal,
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      // Bing can return 204 for the default Node user agent, including after a regional redirect.
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    },
  });

  if (!response.ok || response.status === 204) {
    return [];
  }

  const text = await response.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }

  if (!Array.isArray(json) || !Array.isArray(json[1])) {
    return [];
  }

  const results: SearchResult[] = [];
  for (const item of json[1]) {
    if (typeof item !== "string" || !item.trim()) {
      continue;
    }

    let encodedQuery: string;
    try {
      encodedQuery = encodeURIComponent(item);
    } catch {
      // An unpaired UTF-16 surrogate must not discard the other suggestions.
      continue;
    }

    results.push({
      id: nanoid(),
      query: item,
      description: `Search Bing for '${item}'`,
      url: `https://www.bing.com/search?q=${encodedQuery}`,
    });
  }

  return results;
}
