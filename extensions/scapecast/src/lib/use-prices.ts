import { showToast, Toast } from "@raycast/api";
import { useSharedData } from "./shared-data";
import { get24hPrices, getLatestPrices } from "./prices";

export function usePrices() {
  const prices = useSharedData("prices", async (force) => {
    const [latest, day] = await Promise.all([getLatestPrices(force), get24hPrices(force)]);
    return { latest, day };
  });

  async function refresh() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing prices..." });
    const error = await prices.reload();
    toast.style = error ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = error ? "Couldn't refresh prices" : "Prices refreshed";
    toast.message = error?.message;
  }

  return { ...prices, refresh };
}
