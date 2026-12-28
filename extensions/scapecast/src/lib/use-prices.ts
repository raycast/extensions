import { useSharedData } from "./shared-data";
import { get24hPrices, getLatestPrices } from "./prices";

export function usePrices() {
  return useSharedData("prices", async (force) => {
    const [latest, day] = await Promise.all([getLatestPrices(force), get24hPrices(force)]);
    return { latest, day };
  });
}
