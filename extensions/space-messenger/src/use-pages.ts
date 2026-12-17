import { setTimeout } from "node:timers/promises";
import { usePromise } from "@raycast/utils";
import { useMemo, useRef } from "react";
import { errorMessage, Page } from "./webex";

const noItems: never[] = [];

type LoadPage<T> = (next: string | undefined, signal: AbortSignal, refresh: boolean) => Promise<Page<T>>;
type Cursor = { next: string; visited: string[] };
type PageResult<T> = { loadPage: LoadPage<T>; items?: T[]; error?: string; next?: Cursor };

export function usePages<T extends { id: string }>(loadPage: LoadPage<T>, { enabled = true, delay = 0 } = {}) {
  const abortable = useRef<AbortController>(null);
  const pagesBeforeRefresh = useRef<PageResult<T>[] | null>(null);
  const { data, isLoading, pagination, revalidate } = usePromise(
    (loadPage: LoadPage<T>, delay: number) =>
      async ({
        cursor,
      }: {
        cursor?: Cursor;
      }): Promise<{ data: PageResult<T>[]; hasMore: boolean; cursor?: Cursor }> => {
        const signal = abortable.current!.signal;
        const previous = cursor ? null : pagesBeforeRefresh.current;
        const refresh = previous !== null;
        pagesBeforeRefresh.current = null;
        try {
          if (!cursor && !refresh && delay) await setTimeout(delay, undefined, { signal });
          const page = await loadPage(cursor?.next, signal, refresh);
          const visited = cursor ? [...cursor.visited, cursor.next] : [];
          const next = page.next && !visited.includes(page.next) ? { next: page.next, visited } : undefined;
          return { data: [{ loadPage, items: page.items, next }], hasMore: !!next, cursor: next };
        } catch (error) {
          if (signal.aborted) return { data: [], hasMore: false };
          // Keep loaded rows and the cursor so the user can retry the failed request.
          const next = cursor ?? previous?.at(-1)?.next;
          return {
            data: [...(previous ?? []), { loadPage, error: errorMessage(error), next }],
            hasMore: !!next,
            cursor: next,
          };
        }
      },
    [loadPage, delay],
    { abortable, execute: enabled },
  );

  // usePromise holds the previous data during reloads. A changed search must only show its own results.
  const pages = enabled && data?.[0]?.loadPage === loadPage ? data : undefined;
  const items = useMemo(() => {
    if (!pages) return noItems;
    const entries = pages.flatMap(({ items }) => items?.map((item) => [item.id, item] as const) ?? []);
    return [...new Map(entries).values()];
  }, [pages]);

  return {
    items,
    hasLoaded: pages?.some((page) => page.items !== undefined) ?? false,
    error: isLoading ? undefined : pages?.at(-1)?.error,
    isLoading: enabled && (isLoading || !pages),
    reload: () => {
      if (!enabled) return;
      pagesBeforeRefresh.current = pages?.filter((page) => page.items !== undefined) ?? [];
      return revalidate();
    },
    loadMore:
      pages && pagination?.hasMore
        ? () => {
            if (!isLoading) pagination.onLoadMore();
          }
        : undefined,
  };
}
