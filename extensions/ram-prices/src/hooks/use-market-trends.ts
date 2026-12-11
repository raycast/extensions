import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { getMarketTrends } from "../data/get-market-trends";

export function useMarketTrends({ showErrorToast = true } = {}) {
  return useCachedPromise(getMarketTrends, [], {
    keepPreviousData: true,
    onError: async (error) => {
      if (showErrorToast) {
        await showFailureToast(error, { title: "Could not load RAM market trends" });
      }
    },
  });
}
