import { Action, Tool } from "@raycast/api";
import { changeCart, clampQuantity, lineName } from "../lib/cart";
import { cartSummary } from "../lib/cart-view";
import { requireSession, withSession } from "../lib/ai";
import { lineId } from "../lib/options";
import { OrderType, getCart, getFoodCourt, orderTypeTitle, orderTypesOf, setOrderType } from "../lib/api";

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

/** Names the change and the dish before the cart is touched. Emptying the cart or removing a dish is marked destructive. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const session = await requireSession();
  const cart = await getCart(session.token, session.userId);
  if (!cart?.itemsList.length) return undefined; // Nothing to change; the tool says so.
  if (input.clearAll)
    return {
      style: Action.Style.Destructive,
      message: "Empty your Isthara cart?",
      info: [{ name: "Removes", value: cart.itemsList.map((l) => `${l.itemQuantity} × ${lineName(l)}`).join(", ") }],
    };
  const line = input.lineId ? cart.itemsList.find((l) => lineId(l) === input.lineId) : undefined;
  const info = [
    ...(input.orderType ? [{ name: "Order Type", value: orderTypeTitle(input.orderType) }] : []),
    ...(line && typeof input.quantity === "number"
      ? [{ name: lineName(line), value: `${line.itemQuantity} → ${clampQuantity(input.quantity)}` }]
      : []),
  ];
  if (!info.length) return undefined; // Nothing valid to change; the tool explains.
  const removing = line && clampQuantity(input.quantity ?? 1) === 0;
  return {
    style: removing ? Action.Style.Destructive : Action.Style.Regular,
    message: removing ? `Remove ${lineName(line)} from your cart?` : "Change your Isthara cart?",
    info,
  };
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
