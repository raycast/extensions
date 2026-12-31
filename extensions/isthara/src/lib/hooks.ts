import { useCachedPromise, useCachedState } from "@raycast/utils";
import { getCart, getMenu } from "./api";
import { cachedFoodCourts } from "./foodcourts";
import { Session } from "./session";
import { getVendors } from "./vendors";

/** Every Isthara food court. Public and almost never changes: shown from cache, refetched at most once a day. */
export function useFoodCourts() {
  return useCachedPromise(cachedFoodCourts, [], { keepPreviousData: true });
}

/** The whole menu of a food court. Public data, cached so the command opens instantly. */
export function useMenu(foodCourtId: string, execute = true) {
  return useCachedPromise(getMenu, [foodCourtId], { keepPreviousData: true, execute });
}

/**
 * The restaurants of these food courts and whether each is open. Shown from cache at once and refetched every time,
 * because counters open and close through the day.
 */
export function useVendors(foodCourtIds: string[]) {
  return useCachedPromise(getVendors, [foodCourtIds], { keepPreviousData: true, execute: foodCourtIds.length > 0 });
}

/** The server cart, so menus can show what's already in it. Refetch after changing it. */
export function useCart(session: Session) {
  return useCachedPromise((s: Session) => getCart(s.token, s.userId), [session], { keepPreviousData: true });
}

/** Whether lists show the detail pane. Remembered between launches, like Raycast's own lists. */
export function useShowingDetail() {
  return useCachedState("showingDetail", false);
}
