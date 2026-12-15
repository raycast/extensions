import { getMemories } from "../lib/memory";

/**
 * Returns the food preferences the user asked to remember: favourite dishes and restaurants, things they avoid,
 * and dishes to order without asking (with their `itemId`, `foodCourtId` and the `optionIds` to pass to `add-to-cart`). Call it once per chat, before
 * searching for or ordering food, not for questions about orders or the cart.
 */
export default async function () {
  const memories = await getMemories();
  return memories.map((m) => ({
    id: m.id,
    preference: m.text,
    dish: m.dish,
    restaurant: m.restaurant,
    options: m.options,
    optionIds: m.optionIds,
    itemId: m.itemId,
    foodCourtId: m.foodCourtId,
    orderWithoutAsking: m.orderWithoutAsking || undefined,
    saved: m.savedAt,
  }));
}
