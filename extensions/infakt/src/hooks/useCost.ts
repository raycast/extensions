import { useCachedPromise } from "@raycast/utils";

import { ApiCost } from "@/api/cost";
import { CostObject } from "@/types/cost";

/** One cost with what the list leaves out: its notes and files. */
export function useCost(uuid: CostObject["uuid"]) {
  const { data, error, isLoading, revalidate } = useCachedPromise(ApiCost.get, [uuid], {
    // The view shows the error itself, also next to what it already knows about the cost.
    onError: () => {},
  });

  return { costData: data, costIsLoading: isLoading, costError: error, reloadCost: revalidate };
}
