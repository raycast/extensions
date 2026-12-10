import { getOrders } from "../lib/api";
import { cachedFoodCourts } from "../lib/foodcourts";
import { coordinatesOf, rankCourts } from "../lib/location";
import { parseOrder } from "../lib/orders";
import { readMyCourts as getSelectedCourtIds } from "../lib/my-courts";
import { getSession } from "../lib/session";

type Input = {
  /**
   * The user's latitude in decimal degrees, from the Location tool. Leave it out if you don't have it.
   */
  latitude?: number;

  /**
   * The user's longitude in decimal degrees, from the Location tool. Leave it out if you don't have it.
   */
  longitude?: number;
};

/**
 * Lists every Isthara food court with its ID, name, site (campus, office park or mall), city, and whether the user
 * picked it as one of theirs (`selected`). With the user's coordinates they're sorted nearest first with
 * `distanceMetres`. `nearest` is the nearest selected food court, or without a location the one the user last
 * ordered from; `basis` says which.
 */
export default async function (input: Input) {
  const at = coordinatesOf(input);
  const [courts, picked] = await Promise.all([cachedFoodCourts(), getSelectedCourtIds()]);
  const selected = new Set(picked);
  const ranked = rankCourts(courts, at);
  const view = ranked.map((c) => ({
    id: c.id,
    name: c.title,
    site: c.site,
    city: c.city,
    location: c.location,
    selected: selected.has(c.id),
    deliveryOnly: c.deliveryOnly || undefined,
    distanceMetres: c.distanceMetres,
  }));

  const nearestSelected = at ? ranked.find((c) => selected.has(c.id) && c.distanceMetres !== undefined) : undefined;
  if (nearestSelected) return { basis: "location", nearest: nearestSelected.id, courts: view };
  const recent = await lastOrderedCourt();
  return { basis: recent ? "lastOrder" : "none", nearest: recent, courts: view };
}

async function lastOrderedCourt(): Promise<string | undefined> {
  const session = await getSession();
  if (!session) return undefined;
  try {
    const orders = await getOrders(session.token, session.userId, 0, 5);
    return orders.map(parseOrder).find((o) => o.foodCourtId)?.foodCourtId;
  } catch {
    // Only a hint for ranking; without it the tool still lists every food court.
    return undefined;
  }
}
