import { getPreferenceValues } from "@raycast/api";
import { AuthError } from "./api";
import { getMenu } from "./api";
import { Coordinates, FoodCourtOption, cachedFoodCourts } from "./foodcourts";
import { RankedCourt, rankCourts } from "./location";
import { readMyCourts as getSelectedCourtIds } from "./my-courts";
import { availability, clean, isVeg, itemPrice, readyToServe } from "./format";
import { Session, clearSession, getSession, normalizeMobile } from "./session";
import { MenuItem } from "./types";
import { choiceGroups } from "./options";

const NOT_LOGGED_IN =
  'The user isn\'t logged in to Isthara. Ask them to open the Isthara "Order Food" command once and enter the OTP, then try again.';

/** The login for AI tools. Tools can't show the OTP form, so they point the user to a command instead. */
export async function requireSession(): Promise<Session> {
  const mobile = normalizeMobile(getPreferenceValues<Preferences>().mobile);
  const session = await getSession();
  if (!session || (session.mobile && mobile && session.mobile !== mobile)) throw new Error(NOT_LOGGED_IN);
  return session;
}

/** Runs a tool body, turning an expired login into an instruction the AI can relay. */
export async function withSession<T>(fn: (s: Session) => Promise<T>): Promise<T> {
  const session = await requireSession();
  try {
    return await fn(session);
  } catch (e) {
    if (e instanceof AuthError) {
      await clearSession();
      throw new Error(NOT_LOGGED_IN);
    }
    throw e;
  }
}

export async function courtsById(): Promise<Map<string, FoodCourtOption>> {
  return new Map((await cachedFoodCourts()).map((c) => [c.id, c]));
}

const NEARBY_METRES = 5000;

/**
 * Which food courts a search covers: the one asked for, else the ones the user ticked in Order Food,
 * else (with a location) the ones within 5 km. Nearest first when the location is known.
 */
export async function searchScope(
  foodCourtId: string | undefined,
  at: Coordinates | undefined,
): Promise<RankedCourt[]> {
  const all = await cachedFoodCourts();
  if (foodCourtId) {
    const court = all.find((c) => c.id === foodCourtId);
    if (!court) throw new Error("No food court has that ID. Call get-food-courts for the IDs.");
    return rankCourts([court], at);
  }
  const picked = new Set(await getSelectedCourtIds());
  const selected = all.filter((c) => picked.has(c.id));
  if (selected.length) return rankCourts(selected, at);
  if (at) {
    const nearby = rankCourts(
      all.filter((c) => !c.deliveryOnly),
      at,
    ).filter((c) => (c.distanceMetres ?? Infinity) <= NEARBY_METRES);
    if (nearby.length) return nearby;
  }
  throw new Error(
    "The user hasn't picked their food courts. Call get-food-courts, ask which one they mean, and pass its foodCourtId; or tell them to choose theirs with Choose Food Courts (⌘E) in the Isthara Order Food command.",
  );
}

export async function findMenuItem(foodCourtId: string, itemId: string): Promise<MenuItem> {
  const item = (await getMenu(foodCourtId)).find((m) => m.id === itemId);
  if (!item) throw new Error(`No item ${itemId} on this food court's menu. Search the menu again for its current ID.`);
  return item;
}

/** What the AI sees of a dish. */
export function dishSummary(m: MenuItem, court?: FoodCourtOption, closed = false) {
  const a = court?.deliveryOnly
    ? { orderable: false, label: "Delivery-only food court: order in the Isthara app" }
    : availability(m, closed);
  return {
    itemId: m.id,
    name: clean(m.name),
    restaurant: clean(m.vendorName),
    foodCourtId: m.foodCourtId,
    foodCourt: court?.title,
    price: itemPrice(m),
    veg: isVeg(m),
    canOrder: a.orderable,
    unavailableReason: a.label,
    rating: m.reviewCount ? m.rating : undefined,
    category: m.itemCategory ?? undefined,
    readyToServe: readyToServe(m),
    options: optionSummary(m),
  };
}

/** A dish's choice groups, for `add-to-cart`'s `optionIds`. Undefined for dishes without choices. */
export function optionSummary(m: MenuItem) {
  const groups = choiceGroups(m);
  if (!groups.length) return undefined;
  return groups.map((g) => ({
    group: g.name,
    required: g.required,
    maxChoices: g.max,
    choices: g.choices.map((c) => ({ optionId: c.id, name: c.name, extraPrice: c.extra, isDefault: c.isDefault })),
  }));
}
