import { cached24hPrices, cachedLatestPrices, get24hPrices, getLatestPrices } from "./prices";
import { refreshWithToast, toError } from "./refresh-toast";
import { PartialDataError, useSharedData } from "./shared-data";

export function usePrices() {
  const prices = useSharedData("prices", async (force) => {
    const [latest, day] = await Promise.allSettled([getLatestPrices(force), get24hPrices(force)]);
    if (latest.status === "fulfilled" && day.status === "fulfilled") return { latest: latest.value, day: day.value };
    if (latest.status === "rejected" && day.status === "rejected") throw latest.reason;
    // One feed failed: keep the fresh one, use the cached copy of the other, and still report the failure.
    const failure = toError(latest.status === "rejected" ? latest.reason : (day as PromiseRejectedResult).reason);
    const latestData = latest.status === "fulfilled" ? latest.value : cachedLatestPrices();
    const dayData = day.status === "fulfilled" ? day.value : cached24hPrices();
    if (!latestData || !dayData) throw failure;
    throw new PartialDataError({ latest: latestData, day: dayData }, failure);
  });
  const refresh = () => refreshWithToast("prices", async () => [await prices.reload()]);
  return { ...prices, refresh };
}
