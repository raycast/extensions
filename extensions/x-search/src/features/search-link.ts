export const RESULTS_TABS = ["top", "latest", "people", "media", "lists"] as const;

export type ResultsTab = (typeof RESULTS_TABS)[number];

export type PreferredTab = Extract<ResultsTab, "top" | "latest">;

export const RESULTS_TAB_TITLES: Record<ResultsTab, string> = {
  top: "Top",
  latest: "Latest",
  people: "People",
  media: "Media",
  lists: "Lists",
};

const RESULTS_TAB_LINK_VALUES: Record<ResultsTab, string> = {
  top: "top",
  latest: "live",
  people: "user",
  media: "media",
  lists: "list",
};

export function parsePreferredTab(preference: string | undefined): PreferredTab {
  return preference === "latest" ? "latest" : "top";
}

export function isResultsTab(value: unknown): value is ResultsTab {
  return RESULTS_TABS.some((resultsTab) => resultsTab === value);
}

/** A search query and the search link that opens it. */
export type BuiltSearch = { searchQuery: string; searchLink: string };

/** Returns null when there is nothing to search. */
export function buildSearch(searchQuery: string, resultsTab: ResultsTab): BuiltSearch | null {
  if (searchQuery === "") return null;
  return { searchQuery, searchLink: buildSearchLink(searchQuery, resultsTab) };
}

function buildSearchLink(searchQuery: string, resultsTab: ResultsTab): string {
  const searchLink = new URL("https://x.com/search");
  searchLink.searchParams.set("q", searchQuery);
  searchLink.searchParams.set("src", "typed_query");
  searchLink.searchParams.set("f", RESULTS_TAB_LINK_VALUES[resultsTab]);
  return searchLink.toString();
}
