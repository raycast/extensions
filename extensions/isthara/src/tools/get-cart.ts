import { cartSummary } from "../lib/cart-view";
import { withSession } from "../lib/ai";

/**
 * Returns the user's Isthara cart: its food court, `orderType` (DINE_IN, PICK_UP or DELIVERY) and the
 * `availableOrderTypes` its food court takes, items with quantities and prices, the total in rupees
 * including tax, the user's points balance, and `paidWith`: "points" for dine-in or pickup fully covered by points,
 * "website" for delivery or when the rest has to be paid by UPI or card on isthara.com.
 */
export default async function () {
  return withSession((session) => cartSummary(session));
}
