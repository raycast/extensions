import { showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { FeedError, loadFeeds, readCachedFeeds } from "./sofa/feeds";
import { buildDataset } from "./sofa/normalize";
import { platformName } from "./sofa/platforms";
import { Dataset } from "./sofa/types";

interface SofaState {
  dataset?: Dataset;
  errors: FeedError[];
  fetchedAt?: number;
}

export interface Sofa extends SofaState {
  isLoading: boolean;
  /** Downloads all feeds again, ignoring the cache */
  reload: () => void;
}

function hasData(feeds: object): boolean {
  return Object.keys(feeds).length > 0;
}

/** One line for a toast or an empty view: "macOS, Safari: HTTP 503". */
export function describeErrors(errors: FeedError[]): string {
  if (errors.length === 0) return "";
  const messages = [...new Set(errors.map((error) => error.message))];
  const names = errors.map((error) => platformName(error.platform)).join(", ");
  return messages.length === 1
    ? `${names}: ${messages[0]}`
    : errors.map((e) => `${platformName(e.platform)}: ${e.message}`).join(" · ");
}

/**
 * The SOFA dataset for a view command: shows the cached feeds at once and refreshes them in the background
 * when they are older than an hour.
 */
export function useSofa(): Sofa {
  const [state, setState] = useState<SofaState>(() => {
    const cached = readCachedFeeds();
    return hasData(cached.feeds)
      ? { dataset: buildDataset(cached.feeds), errors: [], fetchedAt: cached.fetchedAt }
      : { errors: [] };
  });
  const [isLoading, setIsLoading] = useState(true);
  const hasDataset = useRef(state.dataset !== undefined);

  const load = useCallback(async (force: boolean) => {
    setIsLoading(true);
    try {
      const result = await loadFeeds({ force });
      if (!hasData(result.feeds)) {
        setState((previous) => ({ ...previous, errors: result.errors }));
      } else if (result.changed || !hasDataset.current) {
        hasDataset.current = true;
        setState({ dataset: buildDataset(result.feeds), errors: result.errors, fetchedAt: result.fetchedAt });
      } else {
        setState((previous) => ({ ...previous, errors: result.errors, fetchedAt: result.fetchedAt }));
      }

      if (result.errors.length > 0 && hasData(result.feeds)) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Some feeds could not be updated",
          message: describeErrors(result.errors),
        });
      } else if (force && result.errors.length === 0) {
        await showToast({ style: Toast.Style.Success, title: "Feeds reloaded" });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const reload = useCallback(() => void load(true), [load]);
  return { ...state, isLoading, reload };
}
