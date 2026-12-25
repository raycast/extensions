import { deliveryOnly, getCart, getFoodCourt, getPoints, orderTypesOf } from "./api";
import { cartFingerprint, cartTotal } from "./cart";
import { friendlyCourtName } from "./foodcourts";
import { clean } from "./format";
import { choicesLabel, lineId } from "./options";
import { Session } from "./session";
import { Cart } from "./types";

/** The cart as the AI sees it, with the points balance so it knows how the order will be paid. */
export async function cartSummary(session: Session, cart?: Cart | null) {
  const [c, points] = await Promise.all([
    cart === undefined ? getCart(session.token, session.userId) : Promise.resolve(cart),
    getPoints(session.token, session.userId),
  ]);
  const items = (c?.itemsList ?? []).map((l) => ({
    lineId: lineId(l),
    itemId: l.itemId,
    name: clean(l.itemName),
    options: choicesLabel(l.orderedItemCustomizations) || undefined,
    restaurant: clean(l.vendorName),
    quantity: l.itemQuantity,
    price: Math.round(((l.markUpTotalPrice ?? 0) + (l.markUpTotalTax ?? 0)) * 100) / 100,
  }));
  const total = items.length ? cartTotal(c) : 0;
  const court = items.length && c?.foodCourtId ? await getFoodCourt(c.foodCourtId).catch(() => undefined) : undefined;
  const delivery = c?.orderType === "DELIVERY" || (court && deliveryOnly(court));
  const availableOrderTypes = court ? orderTypesOf(court) : [];
  return {
    foodCourtId: c?.foodCourtId ?? undefined,
    foodCourt: friendlyCourtName(c?.foodCourtName),
    orderType: items.length ? (delivery ? "DELIVERY" : (c?.orderType ?? "DINE_IN")) : undefined,
    availableOrderTypes,
    items,
    total,
    points,
    paidWith: items.length === 0 ? undefined : !delivery && points + 0.01 >= total ? "points" : "website",
    /** Pass to `place-order`, which orders only if the cart is still exactly this. */
    cartVersion: items.length && c ? cartFingerprint(c) : undefined,
  };
}
