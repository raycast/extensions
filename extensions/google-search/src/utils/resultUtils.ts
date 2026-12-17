import { Icon } from "@raycast/api";
import { SearchMode, SearchResult } from "./types";

interface SearchModeInfo {
  title: string;
  menuIcon: Icon;
  placeholder: string;
  actionTitle: string;
  actionIcon: Icon;
  /** Google's `udm` results filter; absent for the standard results page. */
  udm?: string;
}

export const SEARCH_MODES: Record<SearchMode, SearchModeInfo> = {
  default: {
    title: "All Results",
    menuIcon: Icon.MagnifyingGlass,
    placeholder: "Search Google or enter a URL...",
    actionTitle: "Open in Browser",
    actionIcon: Icon.ArrowRight,
  },
  ai: {
    title: "AI Mode",
    menuIcon: Icon.Stars,
    placeholder: "Search Google with AI or enter a URL...",
    actionTitle: "Search in AI Mode",
    actionIcon: Icon.Stars,
    udm: "50",
  },
  classic: {
    title: "Classic",
    menuIcon: Icon.Globe,
    placeholder: "Search classic Google results or enter a URL...",
    actionTitle: "Search Classic",
    actionIcon: Icon.Globe,
    udm: "14",
  },
};

export function getSearchUrl(query: string, mode: SearchMode = "default"): string {
  const udm = SEARCH_MODES[mode].udm;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}${udm ? `&udm=${udm}` : ""}`;
}

export function getSearchRow(searchText: string): SearchResult | null {
  const query = searchText.trim();
  if (!query) {
    return null;
  }
  return { query, description: `Search Google for '${query}'`, url: getSearchUrl(query) };
}

export function getItemUrl(item: SearchResult, mode: SearchMode): string {
  const siteUrl = item.isNavigation ? normalizeNavigationUrl(item.url) : null;
  return siteUrl ?? getSearchUrl(item.query, mode);
}

export function normalizeNavigationUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  const url = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const { hostname } = new URL(url);
    return hostname && (hasScheme || !hostname.startsWith(".")) ? url : null;
  } catch {
    return null;
  }
}

export function getIcon(item: SearchResult) {
  if (item.isHistory) {
    return Icon.Clock;
  }
  if (item.isNavigation) {
    return Icon.Link;
  }
  return Icon.MagnifyingGlass;
}
