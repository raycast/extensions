import { useCachedPromise, usePromise } from "@raycast/utils";
import { getScope, getSelectedTeam } from "./api";
import { showError } from "./feedback";
import type { Page } from "./types";

/** The account and team all lists belong to. Undefined until it is read from storage. */
export function useScope() {
  const { data } = usePromise(async () => ({ key: await getScope(), team: await getSelectedTeam() }), [], {
    onError: (error) => showError("Could not read your xCloud settings", error),
  });
  return data;
}

/** A searchable, paginated list, shown from cache first. `filters` must hold everything `load` depends on. */
export function usePagedList<T>(name: string, filters: string[], load: (page: number) => Promise<Page<T>>) {
  const scope = useScope();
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
      onError: (error) => showError(`Could not load ${name}`, error),
    },
  );
  return { ...result, isLoading: result.isLoading || !scope, team: scope?.team };
}

/** One cached read that belongs to the current account and team. */
export function useScoped<T>(name: string, load: () => Promise<T>) {
  const scope = useScope();
  const result = useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (_scope: string, _name: string) => load(),
    [scope?.key ?? "", name],
    { execute: Boolean(scope), onError: (error) => showError("Could not load from xCloud", error) },
  );
  return { ...result, isLoading: result.isLoading || !scope, team: scope?.team };
}
