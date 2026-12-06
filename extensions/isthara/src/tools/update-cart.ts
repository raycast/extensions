import { changeCart } from "../lib/cart";
import { cartSummary } from "../lib/cart-view";
import { withSession } from "../lib/ai";
import { lineId } from "../lib/options";
import { OrderType, getCart, getFoodCourt, orderTypesOf, setOrderType } from "../lib/api";

type Input = {
  /**
   * The `lineId` of a cart line, from `get-cart`. The same dish with different options has separate lines.
   * Leave it out when emptying the whole cart.
   */
  lineId?: string;

  /**
   * The new quantity for that dish. 0 removes it.
   */
  quantity?: number;

  /**
   * Set to `true` to empty the whole cart.
   */
  clearAll?: boolean;

  /**
   * Eat there ("DINE_IN") or take it away ("PICK_UP"). Only one of the cart's `availableOrderTypes`.
   */
  orderType?: OrderType;
};

/**
 * Changes how many of a dish are in the cart, removes it, empties the cart, or switches between dining in and
 * picking up. Returns the updated cart.
 */
export default async function (input: Input) {
  return withSession(async (session) => {
    const current = await getCart(session.token, session.userId);
    const court = current?.foodCourtId ?? "";
    if (input.clearAll) return cartSummary(session, await changeCart(session, court, { kind: "clear" }));
    if (input.orderType) {
      if (!current?.itemsList.length) throw new Error("The cart is empty. Add dishes first.");
      const offered = await getFoodCourt(court).then(orderTypesOf);
      if (!offered.includes(input.orderType))
        throw new Error(`This food court only takes ${offered.join(" and ") || "dine-in"} orders.`);
      await setOrderType(session.token, session.userId, input.orderType);
      if (!input.lineId) return cartSummary(session);
    }
    if (!input.lineId || typeof input.quantity !== "number")
      throw new Error("Give a lineId and a quantity, or set clearAll.");
    if (!current?.itemsList.some((l) => lineId(l) === input.lineId))
      throw new Error("That line isn't in the cart. Call get-cart for the lineIds in it.");
    return cartSummary(
      session,
      await changeCart(session, court, { kind: "set", lineId: input.lineId, qty: input.quantity }),
    );
  });
}
