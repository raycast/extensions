import type { GoogleBooksResponse, VolumeItem } from "../types/google-books.dt";
import { logger } from "@chrismessina/raycast-logger";
import { useCachedPromise } from "@raycast/utils";
import { getPreferenceValues, List } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorDetail, MISSING_KEY_ERROR, toSearchError } from "../utils/api";
import { showSearchError } from "../utils/toast";

const searchLogger = logger.child("[Search]");

const GOOGLE_BOOKS_API_URL = "https://www.googleapis.com/books/v1/volumes";
// Google documents a maximum of 40, but returned at most 20 when tested in December 2026.
const PAGE_SIZE = 20;
const NO_ITEMS: VolumeItem[] = [];
const FIELDS = [
  "items(id,selfLink,volumeInfo(title,subtitle,authors,description,categories,",
  "imageLinks/thumbnail,publisher,publishedDate,pageCount,",
  "averageRating,ratingsCount,printType,language,maturityRating,",
  "industryIdentifiers(type,identifier),infoLink),",
  "saleInfo(retailPrice(amount,currencyCode),listPrice(amount,currencyCode),isEbook,buyLink))",
].join("");

type UseSearchReturn = {
  items: VolumeItem[];
  loading: boolean;
  error?: Error;
  revalidate: () => void;
  pagination?: List.Props["pagination"];
};

function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

export function getApiKey(): string {
  return getPreferenceValues<Preferences>().apiKey?.trim() ?? "";
}

function buildSearchUrl(query: string, page: number): string {
  const url = new URL(GOOGLE_BOOKS_API_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("maxResults", PAGE_SIZE.toString());
  url.searchParams.set("startIndex", (page * PAGE_SIZE).toString());
  url.searchParams.set("fields", FIELDS);
  url.searchParams.set("key", getApiKey());
  return url.toString();
}

async function fetchPage(query: string, page: number, signal?: AbortSignal) {
  // Scrolling for more calls this without a render, so check the key here too.
  if (!getApiKey()) throw MISSING_KEY_ERROR;
  const response = await fetch(buildSearchUrl(query, page), { signal });
  if (!response.ok) {
    throw toSearchError(response.status, await response.text());
  }
  const { items = [] } = (await response.json()) as GoogleBooksResponse;
  return { data: items.filter((item) => item.volumeInfo?.title), hasMore: items.length === PAGE_SIZE };
}

function useSearch(query: string, onResults: (query: string) => void): UseSearchReturn {
  const trimmedQuery = query.trim();
  const debouncedQuery = useDebouncedValue(trimmedQuery, 300);
  const [settledQuery, setSettledQuery] = useState("");
  const [rowsQuery, setRowsQuery] = useState<string>();
  const [wasCleared, setWasCleared] = useState(false);

  const abortable = useRef<AbortController>(null);
  const { isLoading, data, error, revalidate, pagination } = useCachedPromise(
    (searchQuery: string) =>
      async ({ page }: { page: number }) => {
        const signal = abortable.current?.signal;
        try {
          return await fetchPage(searchQuery, page, signal);
        } catch (error) {
          if (page === 0 || signal?.aborted) throw error;
          // Throwing here would drop the pages already loaded, so report the error and stop at this page.
          searchLogger.error("Loading more failed", getErrorDetail(error as Error));
          await showSearchError(error as Error);
          return { data: [], hasMore: false };
        }
      },
    [debouncedQuery],
    {
      abortable,
      initialData: [] as VolumeItem[],
      keepPreviousData: true,
      execute: !!debouncedQuery && !!getApiKey(),
      onWillExecute() {
        searchLogger.debug("Searching", { query: debouncedQuery });
      },
      onData(fetchedItems, options) {
        searchLogger.debug("Results received", {
          page: options?.page,
          count: fetchedItems.length,
          books: fetchedItems.map(({ id, volumeInfo }) => `${id} ${volumeInfo.title}`),
        });
        if (options?.page) return;
        setSettledQuery(debouncedQuery);
        setRowsQuery(debouncedQuery);
        if (fetchedItems.length > 0) onResults(debouncedQuery);
      },
      onError(error: Error) {
        searchLogger.error("Search failed", getErrorDetail(error));
        setSettledQuery(debouncedQuery);
      },
    },
  );
  // Google repeats a book or so from one page to the next.
  const books = useMemo(() => [...new Map(data.map((item) => [item.id, item])).values()], [data]);

  useEffect(() => {
    if (!debouncedQuery) setSettledQuery("");
  }, [debouncedQuery]);

  // `keepPreviousData` holds on to the last rows. After the text is cleared, show rows only
  // for the query they answer. This can't wait for the debounce.
  const rowsMatchQuery = rowsQuery === trimmedQuery;
  useEffect(() => {
    if (!trimmedQuery && debouncedQuery) setWasCleared(true);
    else if (trimmedQuery && rowsMatchQuery) setWasCleared(false);
  }, [trimmedQuery, debouncedQuery, rowsMatchQuery]);
  const items = trimmedQuery && (!wasCleared || rowsMatchQuery) ? books : NO_ITEMS;

  // `isLoading` lags the query by the debounce plus a render, so wait until this exact query is answered.
  const loading = !!trimmedQuery && (isLoading || settledQuery !== trimmedQuery);
  // Loading page 2 over cached rows whose refresh is pending or failed would replace them, not add to them.
  const isFirstPageLoaded = !error && rowsQuery === debouncedQuery;
  return { loading, items, error, revalidate, pagination: isFirstPageLoaded ? pagination : undefined };
}

export { useSearch };
