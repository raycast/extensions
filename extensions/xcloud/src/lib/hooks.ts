import { useCachedPromise, usePromise } from "@raycast/utils";
import { getScope, getSelectedTeam } from "./api";
import type { Page } from "./types";

/** The account and team all lists belong to. Undefined until it is read from storage. `quiet` shows no toast. */
export function useScope({ quiet = false } = {}) {
  const { data, error } = usePromise(async () => ({ key: await getScope(), team: await getSelectedTeam() }), [], {
    failureToastOptions: { title: "Could not read your xCloud settings" },
    ...(quiet ? { onError: () => undefined } : {}),
  });
  return { scope: data, scopeError: error };
}

/** A searchable, paginated list, shown from cache first. `filters` must hold everything `load` depends on. */
export function usePagedList<T>(name: string, filters: string[], load: (page: number) => Promise<Page<T>>) {
  const { scope, scopeError } = useScope();
  const result = useCachedPromise(
    // The arguments are the cache key
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    (_scope: string, _name: string, _filters: string) =>
      async ({ page }: { page: number }) => {
        const { items, pagination } = await load(page + 1);
        return { data: items, hasMore: pagination.current_page < pagination.last_page };
      },
    [scope?.key ?? "", name, JSON.stringify(filters)],
    {
      execute: Boolean(scope),
      keepPreviousData: true,
      failureToastOptions: { title: `Could not load ${name}` },
    },
  );
  return {
    ...result,
    error: scopeError ?? result.error,
    isLoading: result.isLoading || (!scope && !scopeError),
    team: scope?.team,
  };
}

/** One cached read that belongs to the current account and team. */
export function useScoped<T>(name: string, load: () => Promise<T>) {
  const { scope, scopeError } = useScope();
  const result = useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (_scope: string, _name: string) => load(),
    [scope?.key ?? "", name],
    { execute: Boolean(scope), failureToastOptions: { title: "Could not load from xCloud" } },
  );
  return {
    ...result,
    error: scopeError ?? result.error,
    isLoading: result.isLoading || (!scope && !scopeError),
    team: scope?.team,
  };
}
