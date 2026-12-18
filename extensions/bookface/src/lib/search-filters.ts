import { SEARCH_TYPE_LABELS, SEARCH_TYPE_ORDER, STAFF_LABEL, type SearchFilter } from "./types";

export const ALL_FILTER = "all" as const;
export type FilterValue = SearchFilter | typeof ALL_FILTER;

const FILTER_VALUES: FilterValue[] = [ALL_FILTER, ...SEARCH_TYPE_ORDER, "staff"];

export function filterLabel(f: SearchFilter): string {
  return f === "staff" ? STAFF_LABEL : SEARCH_TYPE_LABELS[f];
}

// The Search YC command's optional Type argument; anything unknown is "All".
export function parseFilterArgument(value: string | undefined): FilterValue {
  return FILTER_VALUES.find((f) => f === value) ?? ALL_FILTER;
}

// Bookface reads a leading "-" as NOT, so a query made only of exclusions
// matches nearly everything. "Excluding “stripe”" names that case; a query
// mixing terms and exclusions gets undefined.
export function exclusionLabel(query: string): string | undefined {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || !words.every((w) => w.length > 1 && w.startsWith("-"))) return undefined;
  return `Excluding ${words.map((w) => `“${w.slice(1)}”`).join(", ")}`;
}
