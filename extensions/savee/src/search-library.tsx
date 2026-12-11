import { Cache, Grid, Icon } from "@raycast/api";
import { usePromise, withCache } from "@raycast/utils";
import { useEffect, useState } from "react";
import { MAX_SEARCH_PAGE_SIZE, searchLibrary } from "./api";
import { SaveGrid } from "./components/SaveGrid";
import { SaveeErrorView } from "./components/SaveeErrorView";
import { describeSearchesLeft, getRemaining, WEEKLY_SEARCH_POLICY } from "./rate-limit";

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 600;
const CACHE_TTL_MS = 60 * 60 * 1000;

// Keep the weekly count separate from the per-query results.
const quotaCache = new Cache({ namespace: "library-search-quota" });
const QUOTA_KEY = "remaining";

function readRemaining(): number | undefined {
  const raw = quotaCache.get(QUOTA_KEY);
  if (raw === undefined) return undefined;
  const remaining = Number(raw);
  return Number.isFinite(remaining) && remaining >= 0 ? remaining : undefined;
}

async function fetchLibraryPage(query: string, cursor?: string) {
  const { data: page, rateLimits } = await searchLibrary(query, cursor);
  const remaining = getRemaining(rateLimits, WEEKLY_SEARCH_POLICY);
  if (remaining !== undefined) quotaCache.set(QUOTA_KEY, String(remaining));

  return { data: page.data, hasMore: page.has_more, cursor: page.next_cursor ?? undefined };
}

// Only the first page is reused; pagination requests still fetch the next page.
const fetchFirstLibraryPage = withCache((query: string) => fetchLibraryPage(query), { maxAge: CACHE_TTL_MS });

function useDebouncedValue(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);

  return debounced;
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const query = useDebouncedValue(searchText.trim(), DEBOUNCE_MS);
  const [searchesLeft, setSearchesLeft] = useState(readRemaining);
  const canSearch = query.length >= MIN_QUERY_LENGTH;

  const { data, error, isLoading, pagination, revalidate } = usePromise(
    (currentQuery: string) => async (options: { cursor?: string }) => {
      const result = options.cursor
        ? await fetchLibraryPage(currentQuery, options.cursor)
        : await fetchFirstLibraryPage(currentQuery);
      setSearchesLeft(readRemaining());
      return result;
    },
    [query],
    { execute: canSearch, failureToastOptions: { title: "Could Not Search Library" } },
  );

  function refreshLibrary() {
    // An explicit refresh must fetch a new first page; ordinary searches still reuse cached pages.
    fetchFirstLibraryPage.clearCache();
    return revalidate();
  }

  const isTyping = searchText.trim() !== query;
  const saves = canSearch ? (data ?? []) : [];

  return (
    <SaveGrid
      saves={saves}
      isLoading={(canSearch && isLoading) || (isTyping && searchText.trim().length >= MIN_QUERY_LENGTH)}
      searchBarPlaceholder="Search Savee's library"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      onRefresh={refreshLibrary}
      pagination={pagination ? { ...pagination, pageSize: MAX_SEARCH_PAGE_SIZE } : undefined}
      sectionTitle={canSearch ? "Results" : undefined}
      sectionSubtitle={describeSearchesLeft(searchesLeft)}
      emptyView={
        canSearch && error ? (
          <SaveeErrorView error={error} onRetry={refreshLibrary} />
        ) : canSearch ? (
          <Grid.EmptyView
            icon={Icon.MagnifyingGlass}
            title={"Nothing for “" + query + "”"}
            description="Try other words"
          />
        ) : (
          <Grid.EmptyView
            icon={Icon.MagnifyingGlass}
            title="Search Savee's library"
            description={
              "References from everyone on Savee. " +
              (describeSearchesLeft(searchesLeft) ?? "You get 200 searches a week") +
              "."
            }
          />
        )
      }
    />
  );
}
