import { cachedFoodCourts, friendlyCourtName } from "./foodcourts";
import { deliveryOnly, getFoodCourt, lastOrderModes, orderTypesOf, getCart, putCart } from "./api";
import { Session } from "./session";
import { Cart, CartItem, MenuItem, OrderedOption } from "./types";
import { randomUUID } from "node:crypto";
import { choicesKey, choicesLabel, lineId } from "./options";
import { clean } from "./format";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Recomputes a line's totals from its unit prices, picked options and quantity. Isthara's server recomputes them
 * too; these only keep the cart sensible until it does.
 */
export function withQuantity(line: CartItem, qty: number): CartItem {
  const opts = line.orderedItemCustomizations ?? [];
  const extra = opts.reduce((s, o) => s + (o.price ?? 0), 0);
  const markUpExtra = opts.reduce((s, o) => s + (o.markupPrice ?? 0), 0);
  const pct = (line.itemTaxPercentage ?? 0) / 100;
  const tax = (line.taxPerItem ?? 0) + extra * pct;
  const markUpTax = (line.markUpTaxPerItem ?? line.taxPerItem ?? 0) + markUpExtra * pct;
  return {
    ...line,
    itemQuantity: qty,
    totalPrice: round2((line.price + extra) * qty),
    markUpTotalPrice: round2((line.markUpPrice + markUpExtra) * qty),
    totalTax: round2(tax * qty),
    markUpTotalTax: round2(markUpTax * qty),
  };
}

/**
 * The cart line Isthara's website sends. A dish with picked options gets a fresh line ID, the way the website
 * does it, so the same dish with other options stays a separate line.
 */
export function lineFromMenuItem(m: MenuItem, options: OrderedOption[] = []): CartItem {
  const markUpTax = m.markUpTaxValue ?? m.taxValue ?? 0;
  return withQuantity(
    {
      itemId: m.id,
      appItemId: options.length ? randomUUID() : m.id,
      vendorId: m.vendorId,
      vendorName: m.vendorName,
      itemName: clean(m.name),
      itemCategory: m.itemCategory ?? null,
      itemMealCategory: m.mealCategory?.[0] ?? null,
      itemStatus: m.itemStatus,
      taxCategory: m.taxCategory,
      price: m.price,
      markUpPrice: m.markUpPrice,
      itemTaxPercentage: m.taxPercentPerItem,
      taxPerItem: m.taxValue ?? 0,
      markUpTaxPerItem: markUpTax,
      itemQuantity: 1,
      veg: m.itemType === "VEG",
      imgUrl: m.itemImageUrl ?? null,
      rating: m.rating ?? 0,
      packagingCharge: m.packagingCharge ?? 0,
      itemPosCode: m.posCode ?? 0,
      vendorPosCode: m.vendorPosCode ?? 0,
      mrpItem: m.mrpItem ?? false,
      cookingInstruction: null,
      discountAmount: 0,
      cancelledQuantity: 0,
      coDiningPrice: 0,
      orderedItemCustomizations: options,
    },
    1,
  );
}

function emptyCart(session: Session, foodCourtId: string): Cart {
  return {
    userId: session.userId,
    foodCourtId,
    userName: session.name ?? null,
    mobile: session.mobile ?? null,
    platform: "WEB",
    orderNote: null,
    itemsList: [],
    billDetails: null,
  };
}

/** A cart line holds 0 to 20 of a dish; 0 removes it. */
export function clampQuantity(qty: number): number {
  return Math.max(0, Math.min(20, Math.floor(qty)));
}

export type CartChange =
  | { kind: "add"; item: MenuItem; options?: OrderedOption[] }
  | { kind: "set"; lineId: string; qty: number }
  | { kind: "note"; lineId: string; note: string }
  | { kind: "clear" };

/** The cart line holding this dish with exactly these options. */
export function findLine(cart: Cart, itemId: string, options: OrderedOption[] = []): CartItem | undefined {
  const key = choicesKey(options);
  return cart.itemsList.find((l) => l.itemId === itemId && choicesKey(l.orderedItemCustomizations) === key);
}

/** "French Fries (Salted, 150Gm)" */
export function lineName(line: CartItem): string {
  const opts = choicesLabel(line.orderedItemCustomizations);
  return opts ? `${clean(line.itemName)} (${opts})` : clean(line.itemName);
}

/**
 * Reads the server cart, applies one change and writes it back.
 * A cart holds items from one food court, so adding from another one replaces it (the caller confirms first).
 */
export function changeCart(session: Session, foodCourtId: string, change: CartChange): Promise<Cart> {
  // Each change reads the whole cart and writes it back, so two at once (Add pressed twice) would lose one.
  // Run them one after another instead.
  const run = queue.then(() => applyChange(session, foodCourtId, change));
  queue = run.catch(() => undefined);
  return run;
}

let queue: Promise<unknown> = Promise.resolve();

async function addOrderType(foodCourtId: string) {
  const court = await getFoodCourt(foodCourtId).catch(() => undefined);
  const modes = { foodCourtId, orderType: lastOrderModes(foodCourtId) ?? court?.orderType };
  if (deliveryOnly(modes)) return "DELIVERY";
  const types = orderTypesOf(modes);
  if (types.length) return types.includes("DINE_IN") ? "DINE_IN" : "PICK_UP";
  // A positive delivery label is useful. An absent label proves nothing.
  const list = await cachedFoodCourts().catch(() => []);
  return list.some((c) => c.id === foodCourtId && c.deliveryOnly) ? "DELIVERY" : undefined;
}

async function applyChange(session: Session, foodCourtId: string, change: CartChange): Promise<Cart> {
  // Court information improves the cart but is only mandatory at checkout.
  const [stored, mode] = await Promise.all([
    getCart(session.token, session.userId),
    change.kind === "add" ? addOrderType(foodCourtId) : undefined,
  ]);
  const current = stored ?? emptyCart(session, foodCourtId);
  let cart: Cart = { ...current, itemsList: [...current.itemsList] };

  if (change.kind === "clear") {
    cart.itemsList = [];
  } else if (change.kind === "add") {
    if (cart.foodCourtId !== foodCourtId) cart = emptyCart(session, foodCourtId);
    if (mode === "DELIVERY") cart.orderType = mode;
    else if (!cart.orderType && mode) cart.orderType = mode;
    else if (!mode && !cart.itemsList.length && cart.orderType === "DINE_IN") delete cart.orderType;
    cart.foodCourtId = foodCourtId;
    const existing = findLine(cart, change.item.id, change.options);
    const idx = existing ? cart.itemsList.indexOf(existing) : -1;
    if (idx >= 0) cart.itemsList[idx] = withQuantity(cart.itemsList[idx], cart.itemsList[idx].itemQuantity + 1);
    else cart.itemsList.push(lineFromMenuItem(change.item, change.options));
  } else if (change.kind === "note") {
    const note = clean(change.note).slice(0, 200);
    cart.itemsList = cart.itemsList.map((l) =>
      lineId(l) === change.lineId ? { ...l, cookingInstruction: note || null } : l,
    );
  } else {
    const qty = clampQuantity(change.qty);
    cart.itemsList = cart.itemsList
      .map((l) => (lineId(l) === change.lineId ? withQuantity(l, qty) : l))
      .filter((l) => l.itemQuantity > 0);
  }

  await putCart(session.token, cart);
  return (await getCart(session.token, session.userId)) ?? cart;
}

/** Whether the cart belongs to a different food court than the one picked in preferences. */
export async function cartFoodCourtConflict(session: Session, foodCourtId: string): Promise<string | undefined> {
  const cart = await getCart(session.token, session.userId);
  if (cart && cart.itemsList.length > 0 && cart.foodCourtId && cart.foodCourtId !== foodCourtId) {
    return friendlyCourtName(cart.foodCourtName) ?? "another food court";
  }
  return undefined;
}

/** The order note format the website uses: "Item : instruction , ". */
export function orderNote(cart: Cart): string {
  return cart.itemsList.map((l) => `${clean(l.itemName)} : ${l.cookingInstruction || "-"} , `).join("");
}

export function cartTotal(cart: Cart | null | undefined): number {
  const fp = cart?.billDetails?.finalPrice;
  if (typeof fp === "number") return fp;
  return round2((cart?.itemsList ?? []).reduce((s, l) => s + (l.markUpTotalPrice ?? 0) + (l.markUpTotalTax ?? 0), 0));
}

/** A fingerprint of what the user confirmed, so the order is only placed if the cart is still exactly that. */
export function cartFingerprint(cart: Cart): string {
  const lines = cart.itemsList
    .map((l) => `${l.itemId}[${choicesKey(l.orderedItemCustomizations)}]x${l.itemQuantity}`)
    .sort();
  const type = cart.orderType ?? "DINE_IN";
  return `${cart.foodCourtId}|${type}|${lines.join(",")}|${cartTotal(cart)}`;
}
