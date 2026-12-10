import { getFoodCourt } from "./api";
import { clean } from "./format";

/** A restaurant counter in a food court, with whether it takes orders right now. */
export type Vendor = {
  id: string;
  foodCourtId: string;
  name: string;
  rating?: number | null;
  reviewCount?: number | null;
  /** False outside the counter's hours. Isthara flips this through the day, so it's always fetched fresh. */
  open: boolean;
};

/** The restaurants of these food courts. Terminated counters are left out. */
export async function getVendors(foodCourtIds: string[]): Promise<Vendor[]> {
  const courts = await Promise.all(foodCourtIds.map(getFoodCourt));
  return courts.flatMap((fc) =>
    (fc.vendorList ?? [])
      .filter((v) => !v.terminated)
      .map((v) => ({
        id: v.vendorId,
        foodCourtId: fc.foodCourtId,
        name: clean(v.brandName),
        rating: v.rating,
        reviewCount: v.reviewCount,
        // Unknown counts as open: only an explicit false closes a counter.
        open: v.acceptingOrders !== false,
      })),
  );
}

/** Vendor IDs of the counters that aren't taking orders. */
export function closedSet(vendors: Vendor[] | undefined): Set<string> {
  return new Set((vendors ?? []).filter((v) => !v.open).map((v) => v.id));
}
