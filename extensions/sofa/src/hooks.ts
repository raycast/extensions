import { showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useRef } from "react";
import { FeedError, loadFeeds, readCachedFeeds } from "./sofa/feeds";
import { buildDataset } from "./sofa/normalize";
import { platformName } from "./sofa/platforms";
import { Dataset } from "./sofa/types";

export interface Sofa {
  dataset?: Dataset;
  errors: FeedError[];
  fetchedAt?: number;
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
 * when SOFA was last asked for changes more than an hour ago.
 */
export function useSofa(): Sofa {
  const cached = useMemo(() => readCachedFeeds(), []);
  const force = useRef(false);

  const { data, isLoading, revalidate } = usePromise(async () => {
    const forced = force.current;
    force.current = false;
    const result = await loadFeeds({ force: forced });
    if (result.errors.length > 0 && hasData(result.feeds)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Some feeds could not be updated",
        message: describeErrors(result.errors),
      });
    } else if (forced && result.errors.length === 0) {
      await showToast({ style: Toast.Style.Success, title: "Feeds reloaded" });
    }
    return result;
  });

  // Built from this view's own data, so a cache updated elsewhere cannot leave it stale.
  const source = data && hasData(data.feeds) ? data : cached;
  const { feeds, summary } = source;
  const dataset = useMemo(() => (hasData(feeds) ? buildDataset(feeds, summary) : undefined), [feeds, summary]);

  return {
    dataset,
    errors: data?.errors ?? [],
    fetchedAt: data && hasData(data.feeds) ? data.fetchedAt : cached.fetchedAt,
    isLoading,
    reload: () => {
      force.current = true;
      void revalidate();
    },
  };
}
