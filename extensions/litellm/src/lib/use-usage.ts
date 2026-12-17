import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { BUDGET_MAX_AGE, createUsageCache } from "./cache";
import { fetchDailyActivity, fetchUserBudget, getConfig } from "./litellm";

const cache = createUsageCache(new Cache({ namespace: "usage-v1" }));

/** Render cached data immediately; only expired entries trigger network revalidation. */
function useResource<T>(identity: string, key: string, maxAge: number, fetcher: () => Promise<T>) {
  const force = useRef(false);
  const state = usePromise(
    async (identity: string, key: string, maxAge: number) => {
      const shouldForce = force.current;
      force.current = false;
      try {
        await cache.load(identity, key, maxAge, fetcher, shouldForce);
        return { identity, key, maxAge, error: undefined };
      } catch (error) {
        // Keep failures local to this resource so usage survives an unavailable budget endpoint.
        return { identity, key, maxAge, error: error instanceof Error ? error : new Error(String(error)) };
      }
    },
    [identity, key, maxAge],
  );
  const cached = cache.read<T>(identity, key);
  const current = state.data?.identity === identity && state.data.key === key && state.data.maxAge === maxAge;

  return {
    data: cached?.data,
    fetchedAt: cached?.fetchedAt,
    isStale: cached ? Date.now() - cached.fetchedAt >= maxAge : false,
    isLoading: state.isLoading || !current,
    error: current ? state.data?.error : undefined,
    refresh: () => {
      force.current = true;
      return state.revalidate();
    },
  };
}

export function useUsage(startDate: string, endDate: string, maxAge: number) {
  const config = getConfig();
  const identity = cache.activate(config);
  const activity = useResource(identity, `activity:${startDate}:${endDate}`, maxAge, () =>
    fetchDailyActivity(startDate, endDate, config),
  );
  const budget = useResource(identity, "budget", BUDGET_MAX_AGE, () => fetchUserBudget(config));

  return {
    activity,
    budget,
    // Raycast unloads menu-bar commands when isLoading becomes false. Await both requests.
    isLoading: activity.isLoading || budget.isLoading,
    refresh: () => Promise.all([activity.refresh(), budget.refresh()]),
  };
}
