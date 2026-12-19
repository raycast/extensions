import { getOrders } from "../lib/api";
import { withSession } from "../lib/ai";
import { STATE_LABEL, isActive, orderTypeLabel, parseOrder } from "../lib/orders";

type Input = {
  /**
   * How many recent orders to return, newest first. Defaults to 5, at most 20.
   */
  limit?: number;

  /**
   * Set to `true` for only orders still being prepared or ready to collect.
   */
  activeOnly?: boolean;
};

/**
 * Returns the user's recent Isthara orders: order number, when it was placed (ISO 8601), food court, total in
 * rupees, order type (Dine In or Pick Up), status (Preparing, Ready, Collected or Cancelled) and the dishes from each restaurant with their `itemId`s.
 */
export default async function (input: Input) {
  return withSession(async (session) => {
    const size = Math.max(1, Math.min(20, Math.floor(input.limit ?? 5)));
    const orders = (await getOrders(session.token, session.userId, 0, input.activeOnly ? 20 : size))
      .map(parseOrder)
      .filter((o) => !input.activeOnly || isActive(o))
      .slice(0, size);
    return orders.map((o) => ({
      orderNumber: o.number,
      placed: o.placed?.toISOString(),
      foodCourtId: o.foodCourtId,
      foodCourt: o.foodCourt,
      orderType: orderTypeLabel(o.type),
      total: o.total,
      status: STATE_LABEL[o.state],
      restaurants: o.vendors.map((v) => ({
        name: v.name,
        status: STATE_LABEL[v.state],
        items: v.items.map((i) => ({ itemId: i.id, name: i.name, quantity: i.qty, price: i.price })),
      })),
    }));
  });
}
