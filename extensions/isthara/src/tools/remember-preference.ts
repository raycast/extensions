import { Tool } from "@raycast/api";
import { courtsById, findMenuItem } from "../lib/ai";
import { clean } from "../lib/format";
import { addMemory } from "../lib/memory";
import { choicesKey, choicesLabel, resolveChoices } from "../lib/options";

type Input = {
  /**
   * The preference in a short sentence, keeping the user's meaning, e.g.
   * "Only orders pancakes from Uncle Peter's Pancakes; the chocolate pancake is the favourite."
   */
  preference: string;

  /**
   * The `itemId` of the dish the preference is about, from `search-menu`. Needed for `orderWithoutAsking`.
   */
  itemId?: string;

  /**
   * The `foodCourtId` of that dish, from `search-menu`.
   */
  foodCourtId?: string;

  /**
   * For a dish with options: the `optionId`s the user wants it with, as for `add-to-cart`.
   * Needed for `orderWithoutAsking` on such a dish.
   */
  optionIds?: string[];

  /**
   * Set to `true` only when the user explicitly says to order this dish straight away without asking.
   * Needs `itemId` and `foodCourtId`.
   */
  orderWithoutAsking?: boolean;
};

/** Saving a dish to order without confirmation changes how future orders are placed, so the user approves it. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (!input.orderWithoutAsking || !input.itemId || !input.foodCourtId) return undefined;
  const [item, courts] = await Promise.all([findMenuItem(input.foodCourtId, input.itemId), courtsById()]);
  const options = choicesLabel(resolveChoices(item, input.optionIds ?? []));
  return {
    message: `Order ${clean(item.name)} without asking from now on?`,
    info: [
      { name: "Dish", value: `${clean(item.name)}${options ? ` (${options})` : ""}, ${clean(item.vendorName)}` },
      { name: "Food Court", value: courts.get(input.foodCourtId)?.title ?? "" },
      { name: "Limit", value: "Up to 2 at a time and ₹400.00 per order, paid with points" },
    ],
  };
};

/**
 * Saves a lasting food preference in this extension, where it stays until the user asks to forget it.
 * Returns the saved preference with its `id`.
 */
export default async function (input: Input) {
  const preference = clean(input.preference);
  if (!preference) throw new Error("Say what to remember.");
  if (input.orderWithoutAsking && !(input.itemId && input.foodCourtId))
    throw new Error("To order a dish without asking, search for it first and pass its itemId and foodCourtId.");

  let dish: string | undefined;
  let restaurant: string | undefined;
  let optionsKey: string | undefined;
  let options: string | undefined;
  let optionIds: string[] | undefined;
  if (input.itemId && input.foodCourtId) {
    const item = await findMenuItem(input.foodCourtId, input.itemId);
    dish = clean(item.name);
    restaurant = clean(item.vendorName);
    if (input.optionIds?.length || input.orderWithoutAsking) {
      const picked = resolveChoices(item, input.optionIds ?? []);
      optionsKey = choicesKey(picked);
      options = choicesLabel(picked) || undefined;
      optionIds = picked.length ? (input.optionIds ?? []) : undefined;
    }
  }
  return addMemory({
    text: preference,
    dish,
    restaurant,
    options,
    optionsKey,
    optionIds,
    itemId: input.itemId,
    foodCourtId: input.foodCourtId,
    orderWithoutAsking: Boolean(input.orderWithoutAsking),
  });
}
