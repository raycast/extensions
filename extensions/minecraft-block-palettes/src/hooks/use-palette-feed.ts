import { useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import { showError } from "@chrismessina/raycast-kit";
import type { Palette } from "../types";
import { fetchFeedPage, type FeedCursor, type FeedOptions, type FeedPage, type SortOption } from "../utils/api";
import type { PaletteColor } from "../utils/colors";

export type PaletteFeed = {
  palettes: Palette[];
  /** True while a page is loading. */
  isLoading: boolean;
  hasMore: boolean;
  error: Error | null;
  loadMore: () => void;
  reload: () => void;
};

export type PaletteFeedOptions = {
  sort: SortOption;
  /** Debounced query the resolved filter belongs to. */
  query: string;
  /** Resolved block filter. Empty together with an empty query means "all palettes". */
  blocks: string[];
  /** Color filter from the site. Takes precedence over `blocks`. */
  color: PaletteColor | null;
};

type FeedPageRequest = {
  page: number;
  cursor?: FeedCursor;
};

/**
 * Paginated palette feed for a sort order and a resolved block filter.
 *
 * `useCachedPromise` drives the pagination: it keeps the palettes of the previous filter visible while
 * the next one loads and caches the first page between runs. The feed is fetched page by page with a
 * cursor, so a failed page can be retried without skipping results.
 */
export function usePaletteFeed({ sort, query, blocks, color }: PaletteFeedOptions): PaletteFeed {
  const isFiltering = query.length > 0;
  const hasNoMatches = isFiltering && !color && blocks.length === 0;
  const loadMoreRef = useRef<(() => void) | null>(null);

  const { data, isLoading, error, pagination, revalidate } = useCachedPromise(
    (options: FeedOptions) =>
      async (request: FeedPageRequest): Promise<FeedPage> => {
        try {
          return await fetchFeedPage(options, request.cursor);
        } catch (loadError) {
          if (request.page === 0 || !request.cursor) {
            throw loadError;
          }
          // Rejecting a later page makes the hook discard the pages it already holds, so report the
          // failure with a retry instead. The cursor did not change, so trying again loads that same page.
          void showError(loadError, {
            title: "Couldn't Load More Palettes",
            action: { title: "Try Again", onAction: () => loadMoreRef.current?.() },
          });
          return { data: [], hasMore: false, cursor: request.cursor };
        }
      },
    [{ sort, blocks, color }],
    {
      initialData: [] as Palette[],
      keepPreviousData: true,
      execute: !hasNoMatches,
      // A failed first page is explained in the grid's empty view, so it needs no toast.
      onError: (loadError) => console.error("Failed to load palettes", loadError),
    },
  );

  // Retry after a failed "load more" asks for the next page, whose cursor is still the failed page's.
  loadMoreRef.current = pagination?.onLoadMore ?? null;

  const feedError = error ?? null;

  return {
    palettes: hasNoMatches || feedError ? [] : (data ?? []),
    isLoading,
    hasMore: !hasNoMatches && !isLoading && !feedError && Boolean(pagination?.hasMore),
    error: feedError,
    loadMore: () => {
      if (isLoading || feedError || !pagination?.hasMore) {
        return;
      }
      pagination.onLoadMore();
    },
    reload: revalidate,
  };
}
