import { startOfToday } from "date-fns";

import { useCosts } from "@/hooks/useCosts";
import { costFilters, unpaidCosts } from "@/utils/costs";
import { WIDGET_TIME_LIMIT } from "@/utils/widgets";

type Options = {
  filter?: "unpaid" | "overdue";
  /** How many costs are needed. Without it all of them are loaded. */
  limit?: number;
};

/** Costs waiting for a payment, the oldest due date first. For widgets. */
export function useUnpaidCosts({ filter = "unpaid", limit = Infinity }: Options = {}) {
  const { costsData, ...rest } = useCosts({
    filters: costFilters(filter, startOfToday()),
    loadAll: true,
    isEnough: (costs) => unpaidCosts(costs).length >= limit,
    timeLimit: WIDGET_TIME_LIMIT,
  });

  return { ...rest, unpaidCostsData: unpaidCosts(costsData) };
}
