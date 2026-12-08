import { getMenu } from "../lib/api";
import { dishSummary, searchScope } from "../lib/ai";
import { coordinatesOf } from "../lib/location";
import { searchMenu } from "../lib/search";
import { clean, isVeg } from "../lib/format";
import { closedSet, getVendors } from "../lib/vendors";

type Input = {
  /**
   * What to look for: a dish ("chocolate pancake"), a kind of food ("biryani"), or a restaurant name ("Uncle Peter's").
   * Short queries work best; every word has to match.
   */
  query: string;

  /**
   * Only search this food court, by the `id` from `get-food-courts`. Leave it out to search the user's selected
   * food courts (or, with a location and none selected, the ones within 5 km).
   */
  foodCourtId?: string;

  /**
   * The user's latitude from the Location tool, so dishes from the nearest food court come first.
   */
  latitude?: number;

  /**
   * The user's longitude from the Location tool, so dishes from the nearest food court come first.
   */
  longitude?: number;

  /**
   * Set to `true` to return only vegetarian dishes.
   */
  vegOnly?: boolean;
};

/**
 * Searches today's menus of the user's food courts. Returns up to 25 dishes with the `itemId` and
 * `foodCourtId` that `add-to-cart` needs, price in rupees including tax, whether it can be ordered now (a closed
 * restaurant or an out-of-stock dish can't), and whether it's ready to serve or made to order.
 * With coordinates, equally good matches from nearer food courts come first and each has `distanceMetres`.
 */
export default async function (input: Input) {
  const query = clean(input.query);
  if (!query) throw new Error("Give a dish, kind of food or restaurant to search for.");

  const courts = await searchScope(input.foodCourtId, coordinatesOf(input));
  const [menus, vendors] = await Promise.all([
    Promise.allSettled(courts.map((c) => getMenu(c.id))),
    getVendors(courts.map((c) => c.id)).catch(() => []),
  ]);
  const closed = closedSet(vendors);
  const failedToLoad = courts.filter((_, i) => menus[i].status === "rejected").map((c) => c.title);
  const items = menus.flatMap((m) => (m.status === "fulfilled" ? m.value : []));
  const rankOf = new Map(courts.map((c, i) => [c.id, i]));
  const courtOf = new Map(courts.map((c) => [c.id, c]));

  const q = query.toLowerCase();
  const tier = (name: string) => (name.startsWith(q) ? 2 : name.includes(q) ? 1 : 0);
  const matches = searchMenu(items, query, closed)
    .filter((m) => !input.vegOnly || isVeg(m))
    .map((m, i) => ({ m, i, t: tier(clean(m.name).toLowerCase()) }))
    // Better matches first; among equal matches, the nearer food court; then the search's own order.
    .sort((a, b) => b.t - a.t || (rankOf.get(a.m.foodCourtId) ?? 9) - (rankOf.get(b.m.foodCourtId) ?? 9) || a.i - b.i)
    .slice(0, 25)
    .map(({ m }) => ({
      ...dishSummary(m, courtOf.get(m.foodCourtId), closed.has(m.vendorId)),
      distanceMetres: courtOf.get(m.foodCourtId)?.distanceMetres,
    }));

  return { dishes: matches, failedToLoad };
}
