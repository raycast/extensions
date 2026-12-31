import { availability, clean, isVeg, rankScore } from "./format";
import { MenuItem } from "./types";

function words(query: string): string[] {
  return query.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

/**
 * Every word must appear in the dish, its restaurant, category or cuisine. Dishes whose name starts with the query
 * come first, then better rated ones; dishes that can't be ordered now (closed counter, out of stock) go last.
 */
export function searchMenu(items: MenuItem[], query: string, closed = new Set<string>(), limit = 200): MenuItem[] {
  const q = query.toLowerCase().trim();
  const ws = words(query);
  return items
    .map((i) => {
      const name = clean(i.name).toLowerCase();
      const hay = [
        name,
        clean(i.vendorName),
        i.itemCategory,
        ...(i.cuisineCategory ?? []),
        ...(i.subCategoryMenuItem ?? []),
      ]
        .join(" ")
        .toLowerCase();
      // "veg" and "non-veg" filter by type, so "veg pizza" doesn't also match non-veg pizzas.
      const matchesWord = (w: string) =>
        w === "veg" ? isVeg(i) : w === "non-veg" || w === "nonveg" ? !isVeg(i) : hay.includes(w);
      if (!ws.every(matchesWord)) return undefined;
      const orderable = availability(i, closed.has(i.vendorId)).orderable;
      const score = (orderable ? 10 : 0) + (name.startsWith(q) ? 3 : name.includes(q) ? 2 : 0) + rankScore(i) / 10;
      return { i, score };
    })
    .filter((x): x is { i: MenuItem; score: number } => Boolean(x))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.i);
}

/** A restaurant matches when every word is in its name or in the kinds of food it serves ("pizza" finds Domino's). */
export function restaurantMatches(name: string, categories: string, query: string): boolean {
  const hay = `${name} ${categories}`.toLowerCase();
  return words(query).every((w) => hay.includes(w));
}
