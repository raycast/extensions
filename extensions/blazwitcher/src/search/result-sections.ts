import type { SearchResult, Source } from "../types";

export interface ResultSection {
  key: "suggestions" | "tabs" | "spaces" | "history" | "bookmarks";
  title: string;
  results: SearchResult[];
}

const sourceSections: Array<{
  key: ResultSection["key"];
  source: Source | "space";
  title: string;
}> = [
  { key: "tabs", source: "tab", title: "Open Tabs" },
  { key: "spaces", source: "space", title: "ego lite Spaces" },
  { key: "history", source: "history", title: "History" },
  { key: "bookmarks", source: "bookmark", title: "Bookmarks" },
];

export function createResultSections(
  results: SearchResult[],
  query: string,
  topSuggestionsCount = 2,
): ResultSection[] {
  const sections: ResultSection[] = [];
  let remaining = results;
  if (query.trim() && results.length) {
    const suggestions = results.slice(0, topSuggestionsCount);
    sections.push({
      key: "suggestions",
      title: "Top Suggestions",
      results: suggestions,
    });
    remaining = results.slice(suggestions.length);
  }
  const grouped: Record<Source | "space", SearchResult[]> = {
    tab: [],
    space: [],
    history: [],
    bookmark: [],
  };
  for (const result of remaining) {
    const { entry } = result;
    const space =
      entry.source === "tab" && entry.spaceId !== undefined && !entry.tabId;
    grouped[space ? "space" : entry.source].push(result);
  }
  for (const { source, key, title } of sourceSections) {
    if (grouped[source].length)
      sections.push({ key, title, results: grouped[source] });
  }
  return sections;
}
