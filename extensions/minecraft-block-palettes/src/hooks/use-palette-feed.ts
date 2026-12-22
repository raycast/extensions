import { useCallback, useEffect, useRef, useState } from "react";
import { getErrorMessage, showError } from "@chrismessina/raycast-kit";
import type { Palette } from "../types";
import { fetchFeedPage, type SortOption } from "../utils/api";
import type { PaletteColor } from "../utils/colors";

export type PaletteFeed = {
  palettes: Palette[];
  /** True while the first page for the current filter is loading. */
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  error: Error | null;
  totalResults: number;
  loadMore: () => void;
  reload: () => void;
};

type FeedState = Omit<PaletteFeed, "loadMore" | "reload"> & { nextPage: number };

export type PaletteFeedOptions = {
  sort: SortOption;
  /** Debounced query the resolved filter belongs to. */
  query: string;
  /** Resolved block filter. Empty together with an empty query means "all palettes". */
  blocks: string[];
  /** Color filter from the site. Takes precedence over `blocks`. */
  color: PaletteColor | null;
};

const INITIAL_STATE: FeedState = {
  palettes: [],
  isLoading: true,
  isLoadingMore: false,
  hasMore: false,
  error: null,
  totalResults: 0,
  nextPage: 2,
};

function dedupePalettes(palettes: readonly Palette[]): Palette[] {
  const seen = new Set<number>();
  const unique: Palette[] = [];
  for (const palette of palettes) {
    if (!seen.has(palette.id)) {
      seen.add(palette.id);
      unique.push(palette);
    }
  }
  return unique;
}

/**
 * Paginated palette feed for a sort order and a resolved block filter.
 *
 * When the filter changes, the previous palettes stay visible until the first page of the new filter
 * arrives so switching searches or sort orders doesn't flash an empty grid.
 */
export function usePaletteFeed({ sort, query, blocks, color }: PaletteFeedOptions): PaletteFeed {
  const blocksKey = blocks.join(",");
  const filterKey = `${sort}|${query}|${blocksKey}|${color ?? ""}`;
  const isFiltering = query.length > 0;
  const hasNoMatches = isFiltering && !color && blocks.length === 0;

  const [state, setState] = useState<FeedState>(INITIAL_STATE);
  const [reloadToken, setReloadToken] = useState(0);

  const generationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const sortRef = useRef(sort);
  sortRef.current = sort;
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const colorRef = useRef(color);
  colorRef.current = color;
  const hasNoMatchesRef = useRef(hasNoMatches);
  hasNoMatchesRef.current = hasNoMatches;

  useEffect(() => {
    const generation = ++generationRef.current;
    loadingMoreRef.current = false;

    if (hasNoMatches) {
      setState({ ...INITIAL_STATE, isLoading: false });
      return;
    }

    let cancelled = false;
    setState((previous) => ({
      ...previous,
      isLoading: true,
      isLoadingMore: false,
      error: null,
    }));

    fetchFeedPage({ sort: sortRef.current, blocks: blocksRef.current, color: colorRef.current, page: 1 })
      .then((result) => {
        if (cancelled || generation !== generationRef.current) {
          return;
        }
        setState({
          palettes: dedupePalettes(result.palettes),
          isLoading: false,
          isLoadingMore: false,
          hasMore: result.hasMore,
          error: null,
          totalResults: result.totalResults,
          nextPage: 2,
        });
      })
      .catch((error: unknown) => {
        if (cancelled || generation !== generationRef.current) {
          return;
        }
        console.error("Failed to load palettes", error);
        setState({
          ...INITIAL_STATE,
          isLoading: false,
          error: error instanceof Error ? error : new Error(getErrorMessage(error)),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [filterKey, hasNoMatches, reloadToken]);

  const loadMore = useCallback(() => {
    const current = stateRef.current;
    if (hasNoMatchesRef.current || current.isLoading || current.isLoadingMore || current.error || !current.hasMore) {
      return;
    }
    if (loadingMoreRef.current) {
      return;
    }

    loadingMoreRef.current = true;
    const generation = generationRef.current;
    const page = current.nextPage;
    setState((previous) => ({ ...previous, isLoadingMore: true }));

    fetchFeedPage({ sort: sortRef.current, blocks: blocksRef.current, color: colorRef.current, page })
      .then((result) => {
        if (generation !== generationRef.current) {
          return;
        }
        setState((previous) => ({
          ...previous,
          palettes: dedupePalettes([...previous.palettes, ...result.palettes]),
          nextPage: page + 1,
          hasMore: result.hasMore,
          isLoadingMore: false,
        }));
      })
      .catch((error: unknown) => {
        if (generation !== generationRef.current) {
          return;
        }
        console.error("Failed to load more palettes", error);
        setState((previous) => ({ ...previous, isLoadingMore: false }));
        void showError(error, { title: "Failed to Load More Palettes" });
      })
      .finally(() => {
        if (generation === generationRef.current) {
          loadingMoreRef.current = false;
        }
      });
  }, []);

  const reload = useCallback(() => setReloadToken((value) => value + 1), []);

  return { ...state, loadMore, reload };
}
