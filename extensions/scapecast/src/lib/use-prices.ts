import { get24hPrices, getLatestPrices } from "./prices";
import { refreshWithToast } from "./refresh-toast";
import { useSharedData } from "./shared-data";

export function usePrices() {
  const prices = useSharedData("prices", async (force) => {
    const [latest, day] = await Promise.all([getLatestPrices(force), get24hPrices(force)]);
    return { latest, day };
  });
  const refresh = () => refreshWithToast("prices", async () => [await prices.reload()]);
  return { ...prices, refresh };
}
