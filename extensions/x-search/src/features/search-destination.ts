/** Where the AI tool sends the search it builds. */
export const SEARCH_DESTINATIONS = ["browser", "advanced-search", "link-in-reply"] as const;

export type SearchDestination = (typeof SEARCH_DESTINATIONS)[number];

export function isSearchDestination(value: unknown): value is SearchDestination {
  return SEARCH_DESTINATIONS.some((searchDestination) => searchDestination === value);
}
