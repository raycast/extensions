import { get24hPrices, getLatestPrices } from "./prices";
import { refreshWithToast, toError } from "./refresh-toast";
import { PartialDataError, useSharedData } from "./shared-data";

export function usePrices() {
  const prices = useSharedData("prices", async (force) => {
    const [latest, day] = await Promise.allSettled([getLatestPrices(force), get24hPrices(force)]);
    if (latest.status === "fulfilled" && day.status === "fulfilled") return { latest: latest.value, day: day.value };
    if (latest.status === "rejected" && day.status === "rejected") throw latest.reason;
    // One feed failed: keep the fresh one, use the cached copy of the other, and still report the failure.
    const failure = latest.status === "rejected" ? latest.reason : (day as PromiseRejectedResult).reason;
    const data = {
      latest: latest.status === "fulfilled" ? latest.value : await getLatestPrices(),
      day: day.status === "fulfilled" ? day.value : await get24hPrices(),
    };
    throw new PartialDataError(data, toError(failure));
  });
  const refresh = () => refreshWithToast("prices", async () => [await prices.reload()]);
  return { ...prices, refresh };
}
