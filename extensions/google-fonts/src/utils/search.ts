import type { Category, Family } from "../types/catalog";
import { hasTag, tagScore } from "./tags";

export type Filter =
  | { kind: "all" }
  | { kind: "new" }
  | { kind: "category"; category: Category }
  | { kind: "tag"; path: string };

/** "What's New": families Google added in this many days, like SF Symbols' filter of the same name. */
export const NEW_WINDOW_DAYS = 90;

/**
 * Added within the last 90 calendar days (UTC), day 90 included, future dates excluded. `yyyy-mm-dd`
 * strings compare chronologically; `""` (unknown, e.g. the Developer API fallback) is never new.
 */
export function isNew(family: Family, now = Date.now()): boolean {
  if (!family.dateAdded) return false;
  const today = new Date(now).toISOString().slice(0, 10);
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - NEW_WINDOW_DAYS * 864e5).toISOString().slice(0, 10);
  return family.dateAdded >= cutoff && family.dateAdded <= today;
}

export type SortOrder = "popular" | "trending" | "newest" | "name";

export const SORT_LABELS: Record<SortOrder, string> = {
  popular: "Most Popular",
  trending: "Trending",
  newest: "Newest",
  name: "Name",
};

/** Dropdown values are strings; keep the encoding in one place. */
export function encodeFilter(filter: Filter): string {
  if (filter.kind === "category") return `category:${filter.category}`;
  if (filter.kind === "tag") return `tag:${filter.path}`;
  if (filter.kind === "new") return "new";
  return "all";
}

export function decodeFilter(value: string): Filter {
  if (value.startsWith("category:")) return { kind: "category", category: value.slice(9) as Category };
  if (value.startsWith("tag:")) return { kind: "tag", path: value.slice(4) };
  if (value === "new") return { kind: "new" };
  return { kind: "all" };
}

/** Every word must appear in the family name or a designer's name, so "fuenzalida" finds Instrument. */
export function matchesQuery(family: Family, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${family.family} ${family.designers.join(" ")}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

function matchesFilter(family: Family, filter: Filter): boolean {
  if (filter.kind === "category") return family.category === filter.category;
  if (filter.kind === "tag") return hasTag(family, filter.path);
  if (filter.kind === "new") return isNew(family);
  return true;
}

const COMPARE: Record<SortOrder, (a: Family, b: Family) => number> = {
  popular: (a, b) => a.popularity - b.popularity,
  trending: (a, b) => a.trending - b.trending,
  newest: (a, b) => b.dateAdded.localeCompare(a.dateAdded) || a.popularity - b.popularity,
  name: (a, b) => a.family.localeCompare(b.family),
};

/** The order actually applied, for the section header: a tag ranks by match, What's New by date. */
export function sortLabel(filter: Filter, sort: SortOrder): string {
  if (sort === "popular" && filter.kind === "tag") return "Best Match";
  if (sort === "popular" && filter.kind === "new") return SORT_LABELS.newest;
  return SORT_LABELS[sort];
}

export function searchFamilies(families: Family[], query: string, filter: Filter, sort: SortOrder): Family[] {
  const results = families.filter((f) => matchesFilter(f, filter) && matchesQuery(f, query));
  // Inside a tag, the strongest matches lead unless the user picked a different order.
  if (filter.kind === "tag" && sort === "popular") {
    return results.sort((a, b) => tagScore(b, filter.path) - tagScore(a, filter.path) || COMPARE.popular(a, b));
  }
  // What's New reads newest first unless the user picked a different order.
  if (filter.kind === "new" && sort === "popular") return results.sort(COMPARE.newest);
  return results.sort(COMPARE[sort]);
}
