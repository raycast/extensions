import { LaunchType, Tool, launchCommand, open } from "@raycast/api";
import { requiresDeliveryCheckout, getCart, getPoints, orderTypeTitle, placeOrderWithPoints } from "../lib/api";
import { cartFingerprint, cartTotal, lineName, orderNote } from "../lib/cart";
import { choicesKey } from "../lib/options";
import { requireSession, withSession } from "../lib/ai";
import { friendlyCourtName } from "../lib/foodcourts";
import { rupees } from "../lib/format";
import { autoOrderItemIds } from "../lib/memory";
import { WEBSITE_CART } from "../lib/order";
import { Cart } from "../lib/types";

type Input = {
  /**
   * The `cartVersion` from the last `get-cart`, `add-to-cart` or `update-cart` result. The order is refused if the
   * cart's dishes, choices, quantities, food court, order type or total changed since, so nothing the user didn't
   * see gets ordered.
   */
  cartVersion: string;
};

// An order made only of dishes the user said to order without asking skips the confirmation, up to this much.
const AUTO_ORDER_LIMIT = 400;
const MAX_AUTO_QUANTITY = 2;

function lines(cart: Cart): string {
  return cart.itemsList.map((l) => `${l.itemQuantity} × ${lineName(l)}`).join(", ");
}

/**
 * Always confirms, except for an order paid with points that holds only dishes the user told the AI to order
 * without asking (`remember-preference` with `orderWithoutAsking`), at most 2 of each and ₹400 in all.
 */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const session = await requireSession();
  const [cart, points, auto] = await Promise.all([
    getCart(session.token, session.userId),
    getPoints(session.token, session.userId),
    autoOrderItemIds(),
  ]);
  // Nothing to order, or not the cart the user was shown: the tool refuses either way.
  if (!cart?.itemsList.length || cartFingerprint(cart) !== input.cartVersion) return undefined;
  const total = cartTotal(cart);
  const where = friendlyCourtName(cart.foodCourtName) ?? "Isthara";

  if (await requiresDeliveryCheckout(cart))
    return {
      message: "Open Isthara’s cart to choose a delivery address and finish checkout?",
      info: [
        { name: "Items", value: lines(cart) },
        { name: "Food Court", value: where },
      ],
    };
  if (points + 0.01 < total) {
    return {
      message: `You have ${rupees(points)} in points. Open isthara.com to pay the remaining ${rupees(total - points)} by UPI or card?`,
      info: [
        { name: "Items", value: lines(cart) },
        { name: "Food Court", value: where },
        { name: "Order Type", value: orderTypeTitle(cart.orderType) },
        { name: "Total", value: rupees(total) },
      ],
    };
  }

  const preApproved =
    total <= AUTO_ORDER_LIMIT &&
    cart.itemsList.every(
      (l) => auto.get(l.itemId) === choicesKey(l.orderedItemCustomizations) && l.itemQuantity <= MAX_AUTO_QUANTITY,
    );
  if (preApproved) return undefined;

  return {
    message: `Place this order for ${rupees(total)} with your Isthara points? It can't be undone.`,
    info: [
      { name: "Items", value: lines(cart) },
      { name: "Food Court", value: where },
      { name: "Order Type", value: orderTypeTitle(cart.orderType) },
      { name: "Total", value: rupees(total) },
      { name: "Points Left", value: rupees(points - total) },
    ],
  };
};

/**
 * Delivery always opens Isthara’s cart for address selection and checkout, even when points cover the total.
 * For dine-in and pick-up, when the points cover the total it pays with points and returns the order
 * number. Otherwise it opens the cart on isthara.com, where the user pays the rest by UPI or card, and returns
 * `openedWebsite: true` with the amount still to pay.
 */
export default async function (input: Input) {
  return withSession(async (session) => {
    const [cart, points] = await Promise.all([
      getCart(session.token, session.userId),
      getPoints(session.token, session.userId),
    ]);
    if (!cart?.itemsList.length) throw new Error("The cart is empty. Add dishes with add-to-cart first.");
    const total = cartTotal(cart);
    if (cartFingerprint(cart) !== input.cartVersion)
      throw new Error(
        "The cart changed since it was shown. Nothing was ordered. Call get-cart and show the user the cart again.",
      );

    if (await requiresDeliveryCheckout(cart)) {
      await open(WEBSITE_CART);
      return {
        openedWebsite: true,
        placed: false,
        message: "Choose your delivery address and complete checkout on Isthara.",
      };
    }
    if (points + 0.01 < total) {
      await open(WEBSITE_CART);
      return {
        openedWebsite: true,
        total,
        pointsUsed: points,
        toPayOnWebsite: Math.round((total - points) * 100) / 100,
      };
    }

    const order = await placeOrderWithPoints(session.token, session.userId, orderNote(cart));
    launchCommand({ name: "order-status", type: LaunchType.Background }).catch(() => undefined);
    return {
      placed: true,
      orderNumber: typeof order.orderNum === "string" ? order.orderNum : undefined,
      items: lines(cart),
      foodCourt: friendlyCourtName(cart.foodCourtName),
      orderType: orderTypeTitle(cart.orderType),
      total,
      pointsLeft: Math.round((points - total) * 100) / 100,
    };
  });
}
