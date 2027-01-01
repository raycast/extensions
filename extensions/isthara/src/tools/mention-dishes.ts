import { getMenu } from "../lib/api";
import { dishSummary, searchScope } from "../lib/ai";
import { clean, rankScore, rupees } from "../lib/format";
import { searchMenu } from "../lib/search";
import { closedSet, getVendors } from "../lib/vendors";

type Input = {
  /** What the user typed after choosing the search, empty for the default list. */
  query: string;
};

type Item = { title: string; content: string; description?: string; icon?: string };

/** Dishes on today's menus of your food courts, for the AI Chat `@` menu. */
export default async function (input: Input): Promise<Item[]> {
  const query = clean(input.query);
  const courts = await searchScope(undefined, undefined).catch(() => []);
  if (!courts.length) return [];
  const ids = courts.map((c) => c.id);
  const [menus, vendors] = await Promise.all([
    Promise.all(ids.map((id) => getMenu(id).catch(() => []))),
    getVendors(ids).catch(() => []),
  ]);
  const closed = closedSet(vendors);
  const courtOf = new Map(courts.map((c) => [c.id, c]));
  // Before anything is typed: today's trending dishes, then the best rated ones you can order now.
  const found = query
    ? searchMenu(menus.flat(), query, closed, 30)
    : menus
        .flat()
        .filter((m) => !closed.has(m.vendorId))
        .sort((a, b) => Number(Boolean(b.trending)) - Number(Boolean(a.trending)) || rankScore(b) - rankScore(a))
        .slice(0, 20);
  return found.map((m) => {
    const d = dishSummary(m, courtOf.get(m.foodCourtId), closed.has(m.vendorId));
    return {
      title: d.name,
      description: `${d.restaurant} · ${rupees(d.price)}${d.canOrder ? "" : ` · ${d.unavailableReason}`}`,
      content: JSON.stringify(d),
    };
  });
}
