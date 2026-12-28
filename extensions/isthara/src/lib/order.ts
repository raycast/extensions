import { Alert, Icon, LaunchType, Toast, confirmAlert, launchCommand, open, showToast } from "@raycast/api";
import { deliveryOnly, getCart, getFoodCourt, getMenu, getPoints, orderTypeTitle, placeOrderWithPoints } from "./api";
import { cartFingerprint, cartTotal, changeCart, cartFoodCourtConflict, findLine, lineName, orderNote } from "./cart";
import { openCommand, showError } from "./errors";
import { friendlyCourtName } from "./foodcourts";
import { availability, clean, rupees } from "./format";
import { ParsedOrder } from "./orders";
import { Session } from "./session";
import { hasChoices, lineId } from "./options";
import { Cart, MenuItem, Order, OrderedOption } from "./types";
import { closedSet, getVendors } from "./vendors";

/** What the toast's View Cart button does. Views pass a push to their own cart screen, so ⎋ comes back. */
export type ViewCart = () => void;

const launchCart: ViewCart = () => void openCommand("cart");

/**
 * Adds one of an item, with the options picked for it. If the cart is from another food court, asks before
 * replacing it.
 */
export async function addToCart(
  session: Session,
  foodCourtId: string,
  item: MenuItem,
  options: OrderedOption[] = [],
  viewCart: ViewCart = launchCart,
): Promise<boolean> {
  try {
    const other = await cartFoodCourtConflict(session, foodCourtId);
    if (other) {
      const ok = await confirmAlert({
        title: "Start a new cart?",
        message: `Your cart has items from ${other}. A cart can only hold one food court, so adding this clears it.`,
        icon: Icon.Cart,
        primaryAction: { title: "Clear and Add", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return false;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Adding ${clean(item.name)}` });
    const cart = await changeCart(session, foodCourtId, { kind: "add", item, options });
    const line = findLine(cart, item.id, options);
    if (!line) throw new Error("Isthara did not return the dish in your cart.");
    const name = lineName(line);
    const qty = line.itemQuantity;
    toast.style = Toast.Style.Success;
    toast.title = `Added ${name}`;
    toast.message =
      qty > 1 ? `${qty} in cart · Total ${rupees(cartTotal(cart))}` : `Cart total ${rupees(cartTotal(cart))}`;
    toast.primaryAction = {
      title: "View Cart",
      shortcut: { macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } },
      onAction: (t) => {
        t.hide();
        viewCart();
      },
    };
    return true;
  } catch (e) {
    await showError("Couldn't add to cart", e);
    return false;
  }
}

/** Restaurants in the cart whose counters stopped taking orders since the dishes were added. */
async function closedInCart(cart: Cart): Promise<string[]> {
  if (cart.orderType === "DELIVERY") throw new Error("Complete delivery on Isthara to choose your address.");
  if (!cart.foodCourtId) return [];
  const fc = await getFoodCourt(cart.foodCourtId);
  if (deliveryOnly(fc)) throw new Error("Complete delivery on Isthara to choose your address.");
  const closed = new Set((fc.vendorList ?? []).filter((v) => v.acceptingOrders === false).map((v) => v.vendorId));
  return [...new Set(cart.itemsList.filter((l) => closed.has(l.vendorId)).map((l) => clean(l.vendorName)))];
}

/**
 * Places the cart as an order paid with Isthara points. This spends real points, so it:
 * checks the balance, shows the exact items and total, and re-reads the cart after you confirm,
 * refusing to order if anything changed in between.
 */
export async function placeOrder(session: Session): Promise<Order | undefined> {
  try {
    const [cart, points] = await Promise.all([
      getCart(session.token, session.userId),
      getPoints(session.token, session.userId),
    ]);
    if (!cart || cart.itemsList.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Your cart is empty" });
      return undefined;
    }
    const total = cartTotal(cart);
    if (!(total > 0)) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't work out the cart total" });
      return undefined;
    }
    const closed = await closedInCart(cart);
    if (closed.length) {
      await showToast({
        style: Toast.Style.Failure,
        title: `${closed.join(", ")} ${closed.length === 1 ? "is" : "are"} closed`,
        message: "Remove those dishes to order the rest.",
      });
      return undefined;
    }
    if (points + 0.01 < total) {
      // Not enough points: hand over to Isthara's own checkout. The cart lives on Isthara's server, so the
      // website already shows these items; it uses the points you have and takes the rest by UPI or card.
      await payOnWebsite(total, points);
      return undefined;
    }

    const lines = cart.itemsList.map((l) => `${l.itemQuantity} × ${lineName(l)}`).join("\n");
    const ok = await confirmAlert({
      title: `Place order for ${rupees(total)}?`,
      message: `${lines}\n\n${orderTypeTitle(cart.orderType)} at ${friendlyCourtName(cart.foodCourtName) ?? "Isthara"}. Paid with Isthara points. You'll have ${rupees(points - total)} left. This can't be undone.`,
      icon: Icon.Cart,
      primaryAction: { title: "Place Order" },
      rememberUserChoice: false,
    });
    if (!ok) return undefined;

    const toast = await showToast({ style: Toast.Style.Animated, title: "Placing order" });
    const now = await getCart(session.token, session.userId);
    if (!now || cartFingerprint(now) !== cartFingerprint(cart)) {
      toast.style = Toast.Style.Failure;
      toast.title = "Your cart changed";
      toast.message = "Nothing was ordered. Check the cart and try again.";
      return undefined;
    }

    const order = await placeOrderWithPoints(session.token, session.userId, orderNote(now));
    toast.style = Toast.Style.Success;
    toast.title = typeof order.orderNum === "string" ? `Order ${order.orderNum} placed` : "Order placed";
    toast.message = `${rupees(total)} paid with points`;
    // Wake the menu bar status so the new order shows up now, not at its next refresh. It may be turned off.
    launchCommand({ name: "order-status", type: LaunchType.Background }).catch(() => undefined);
    return order;
  } catch (e) {
    await showError("Couldn't place the order", e);
    return undefined;
  }
}

/** Puts the items of a past order back in the cart, skipping anything that's off the menu today. */
export async function orderAgain(
  session: Session,
  order: ParsedOrder,
  viewCart: ViewCart = launchCart,
): Promise<boolean> {
  if (!order.foodCourtId) return false;
  try {
    const other = await cartFoodCourtConflict(session, order.foodCourtId);
    if (other) {
      const ok = await confirmAlert({
        title: "Start a new cart?",
        message: `Your cart has items from ${other}. A cart can only hold one food court, so this clears it.`,
        icon: Icon.Cart,
        primaryAction: { title: "Clear and Add", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return false;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to cart" });
    const [items, vendors] = await Promise.all([getMenu(order.foodCourtId), getVendors([order.foodCourtId])]);
    const menu = new Map(items.map((m) => [m.id, m]));
    const closed = closedSet(vendors);
    const skipped: string[] = [];
    const withOptions: string[] = [];
    let cart = null;
    for (const line of order.vendors.flatMap((v) => v.items)) {
      const m = line.id ? menu.get(line.id) : undefined;
      // Past orders don't record which options were picked, so dishes with options are left for the menu.
      const orderable = m ? availability(m, closed.has(m.vendorId)).orderable : false;
      if (m && hasChoices(m) && orderable) {
        withOptions.push(line.name);
        continue;
      }
      if (!m || !orderable || line.qty < 1) {
        skipped.push(line.name);
        continue;
      }
      cart = await changeCart(session, order.foodCourtId, { kind: "add", item: m });
      const added = findLine(cart, m.id);
      if (added && added.itemQuantity < line.qty)
        cart = await changeCart(session, order.foodCourtId, { kind: "set", lineId: lineId(added), qty: line.qty });
    }
    const optionsNote = withOptions.length ? `Add ${withOptions.join(", ")} from the menu to pick options.` : undefined;
    if (!cart) {
      toast.style = Toast.Style.Failure;
      toast.title = skipped.length ? "None of these items are available now" : "These dishes need options picked";
      toast.message = optionsNote;
      return false;
    }
    toast.style = Toast.Style.Success;
    toast.title = skipped.length ? `Added, except ${skipped.join(", ")}` : "Added to cart";
    toast.message = optionsNote ?? `Cart total ${rupees(cartTotal(cart))}`;
    toast.primaryAction = {
      title: "View Cart",
      shortcut: { macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } },
      onAction: (t) => {
        t.hide();
        viewCart();
      },
    };
    return true;
  } catch (e) {
    await showError("Couldn't add to cart", e);
    return false;
  }
}

export const WEBSITE_CART = "https://isthara.com/mbd/cart";

/** Opens the cart on isthara.com, where Cashfree takes UPI (Google Pay, PhonePe…) or a card. */
export async function payOnWebsite(total: number, points: number): Promise<void> {
  await open(WEBSITE_CART);
  await showToast({
    style: Toast.Style.Success,
    title: `Pay ${rupees(Math.max(0, total - points))} on isthara.com`,
    message:
      points > 0 ? `Your ${rupees(points)} in points is used first. Press Proceed to Pay.` : "Press Proceed to Pay.",
  });
}
