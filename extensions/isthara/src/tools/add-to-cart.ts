import { Action, Tool } from "@raycast/api";
import { getCart } from "../lib/api";
import { changeCart, findLine } from "../lib/cart";
import { choicesLabel, lineId, resolveChoices } from "../lib/options";
import { cartSummary } from "../lib/cart-view";
import { courtsById, findMenuItem, requireSession, withSession } from "../lib/ai";
import { friendlyCourtName } from "../lib/foodcourts";
import { availability, clean } from "../lib/format";
import { closedSet, getVendors } from "../lib/vendors";

type Input = {
  /**
   * The `itemId` of the dish, from `search-menu`.
   */
  itemId: string;

  /**
   * The `foodCourtId` of the dish, from `search-menu`.
   */
  foodCourtId: string;

  /**
   * For a dish with `options` in `search-menu`: the `optionId`s the user picked, one from each required group and
   * no more than `maxChoices` from any group. Leave it out for dishes without options.
   */
  optionIds?: string[];

  /**
   * How many to have in the cart. Defaults to 1.
   */
  quantity?: number;
};

/**
 * Asks before adding only if the cart holds another food court's items, because a cart holds one food court
 * and adding replaces them.
 */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const session = await requireSession();
  const cart = await getCart(session.token, session.userId);
  if (!cart?.itemsList.length || !cart.foodCourtId || cart.foodCourtId === input.foodCourtId) return undefined;
  const [item, courts] = await Promise.all([findMenuItem(input.foodCourtId, input.itemId), courtsById()]);
  const picked = choicesLabel(resolveChoices(item, input.optionIds ?? []));
  const added = picked ? `${clean(item.name)} (${picked})` : clean(item.name);
  return {
    style: Action.Style.Destructive,
    message: `Your cart has items from ${friendlyCourtName(cart.foodCourtName) ?? "another food court"}. Clear it to add ${clean(item.name)}?`,
    info: [
      { name: "Removes", value: cart.itemsList.map((l) => `${l.itemQuantity} × ${clean(l.itemName)}`).join(", ") },
      {
        name: "Adds",
        value: `${input.quantity ?? 1} × ${added} (${courts.get(input.foodCourtId)?.title ?? ""})`,
      },
    ],
  };
};

/**
 * Puts a dish in the user's Isthara cart (the same cart as the app and website) and returns the whole cart,
 * its total in rupees and the user's points. Adding a dish already in the cart with the same options sets its
 * quantity; other options make a separate line. Fails with the missing group's name if a required option is missing.
 */
export default async function (input: Input) {
  return withSession(async (session) => {
    const [item, courts, vendors] = await Promise.all([
      findMenuItem(input.foodCourtId, input.itemId),
      courtsById(),
      getVendors([input.foodCourtId]),
    ]);
    if (courts.get(input.foodCourtId)?.deliveryOnly)
      throw new Error("That's a delivery-only food court, which this extension can't order from. Use the Isthara app.");
    const a = availability(item, closedSet(vendors).has(item.vendorId));
    if (!a.orderable) throw new Error(`${clean(item.name)} can't be ordered right now: ${a.label}.`);
    const options = resolveChoices(item, input.optionIds ?? []);
    const qty = Math.max(1, Math.min(20, Math.floor(input.quantity ?? 1)));
    let cart = await changeCart(session, input.foodCourtId, { kind: "add", item, options });
    const line = findLine(cart, item.id, options);
    if (line && line.itemQuantity !== qty)
      cart = await changeCart(session, input.foodCourtId, { kind: "set", lineId: lineId(line), qty });
    return cartSummary(session, cart);
  });
}
