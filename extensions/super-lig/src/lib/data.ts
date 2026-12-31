import { useCachedPromise } from "@raycast/utils";
import { getCurrentSeasonMatches } from "../api";
import { Match } from "../types";

type Options = { keepToast?: boolean };

/**
 * The current season's matches, cached between launches. Views and widgets share the cache, so a match page pushed
 * from Fixtures shows the score Fixtures loaded and then follows it.
 * Widgets can't show the failure toast `useCachedPromise` shows by default, so they put the error on their card.
 */
export const useSeasonMatches = ({ keepToast = true }: Options = {}) =>
  useCachedPromise(getCurrentSeasonMatches, [], {
    keepPreviousData: true,
    ...(keepToast ? {} : { onError: () => undefined }),
  });

export const findMatch = (matches: Match[] | undefined, id: string) => matches?.find((m) => m.id === id);
