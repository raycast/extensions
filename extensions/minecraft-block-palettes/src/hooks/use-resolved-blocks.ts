import { useCallback, useEffect, useState } from "react";
import { resolveBlocksForQuery } from "../utils/api";
import { getColorForQuery, type PaletteColor } from "../utils/colors";

export type ResolvedBlocks = {
  /** Debounced query the resolved filter belongs to. Empty means no filter. */
  query: string;
  /** Blocks to filter palettes by. Empty with a non-empty query and no color means nothing matched. */
  blocks: string[];
  /** Color filter when the query names one of the site's colors. */
  color: PaletteColor | null;
  isResolving: boolean;
  error: Error | null;
  retry: () => void;
};

type Resolution = { query: string; blocks: string[]; color: PaletteColor | null };

const EMPTY_RESOLUTION: Resolution = { query: "", blocks: [], color: null };

/**
 * Resolves a (debounced) search query into a block or color filter.
 *
 * Color names ("purple", "purple color") map to the site's color filter without a lookup. Other queries
 * resolve to block names. While a new query is being resolved, the previously resolved filter stays
 * committed so the feed keeps showing results instead of flashing empty. Clearing the query resets the
 * filter immediately.
 */
export function useResolvedBlocks(query: string): ResolvedBlocks {
  const [ready, setReady] = useState<Resolution>(EMPTY_RESOLUTION);
  const [failure, setFailure] = useState<{ query: string; error: Error } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!query) {
      setReady((previous) => (previous.query === "" ? previous : EMPTY_RESOLUTION));
      setFailure(null);
      return;
    }

    setFailure(null);

    const color = getColorForQuery(query);
    if (color) {
      setReady({ query, blocks: [], color });
      return;
    }

    let cancelled = false;
    resolveBlocksForQuery(query)
      .then((blocks) => {
        if (cancelled) {
          return;
        }
        setReady({ query, blocks, color: null });
      })
      .catch((resolutionError: unknown) => {
        if (cancelled) {
          return;
        }
        console.error("Failed to resolve search query", resolutionError);
        setFailure({
          query,
          error: resolutionError instanceof Error ? resolutionError : new Error(String(resolutionError)),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [query, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const error = failure && failure.query === query ? failure.error : null;
  const isResolving = query.length > 0 && ready.query !== query && !error;
  // An empty query always means "no filter", even on the render before the effect above has run.
  const committed = query.length === 0 ? EMPTY_RESOLUTION : ready;

  return {
    query: committed.query,
    blocks: committed.blocks,
    color: committed.color,
    isResolving,
    error,
    retry,
  };
}
