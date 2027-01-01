export const SEARCH_MODE_IDS = ["default", "ai", "classic"] as const;

export type SearchMode = (typeof SEARCH_MODE_IDS)[number];

export const DEFAULT_MODE: SearchMode = "default";

export function isSearchMode(value: unknown): value is SearchMode {
  return (SEARCH_MODE_IDS as readonly unknown[]).includes(value);
}

export interface SearchResult {
  description?: string;
  query: string;
  url: string;
  isNavigation?: boolean;
  isHistory?: boolean;
  mode?: SearchMode;
}

export type SuggestResponse = [
  query: string,
  suggestions?: string[],
  descriptions?: string[],
  unused?: unknown,
  metadata?: { "google:suggesttype"?: string[] },
];
