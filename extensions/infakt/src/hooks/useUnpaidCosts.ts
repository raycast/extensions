import { startOfToday } from "date-fns";

import { useCosts } from "@/hooks/useCosts";
import { costFilters, unpaidCosts } from "@/utils/costs";

/** Costs waiting for a payment, the oldest due date first. */
export function useUnpaidCosts() {
  const { costsData, ...rest } = useCosts({ filters: costFilters("unpaid", startOfToday()), loadAll: true });

  return { ...rest, unpaidCostsData: unpaidCosts(costsData) };
}
