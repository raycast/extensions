import { STRIPE_PAGE_SIZE, buildListParams, type StripeListParams } from "@src/lib/pagination";
import {
  buildCustomerScopedQuery,
  customerEmailQuery,
  isSearchFallbackError,
  matchesText,
  type SearchPlan,
} from "@src/lib/search";

/**
 * Loads one page of a searchable read view (see `useSearchableList`). No Raycast imports: unit tested in
 * load-searchable-page.test.ts with fake list and search endpoints.
 */

/** How many list or search pages one load may read to find a match when results are filtered client-side. */
export const MAX_FILTERED_PAGES = 4;

export type ListResponse<T> = { data: T[]; has_more: boolean };
export type SearchResponse<T> = { data: T[]; has_more: boolean; next_page?: string | null };
export type SearchParams = { query: string; limit: number; page?: string };

/** Position in the results: a list cursor, or a search page token with the query it belongs to. */
export type Cursor = { mode: "list"; after?: string } | { mode: "search"; query: string; page?: string };
export type Page<T> = { data: T[]; hasMore: boolean; cursor?: Cursor };

export type PageEndpoints<T> = {
  list: (params: StripeListParams) => Promise<ListResponse<T>>;
  search: (params: SearchParams) => Promise<SearchResponse<T>>;
  retrieve: (id: string) => Promise<T>;
  searchCustomerIds: (query: string) => Promise<string[]>;
  matchesFilter: (item: T) => boolean;
  searchFields: (item: T) => Array<string | number | null | undefined>;
  /** Throws when the scope changed while a request was in flight. Called after every response. */
  check: () => void;
  /** Called when Search failed on the first page and the view fell back (`raw`: to showing nothing). */
  onSearchFallback: (error: unknown, raw: boolean) => void;
};

const isResourceMissing = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  ((error as { code?: string }).code === "resource_missing" || (error as { statusCode?: number }).statusCode === 404);

/**
 * One page for `plan` at `cursor` (undefined for the first page).
 *
 * Search is unavailable in some regions (India) and may reject a query: on the first page the view then falls back
 * to listing and filtering the loaded items client-side. A query the user typed in search syntax cannot be filtered
 * client-side, so it shows nothing instead. Other errors (authentication, permissions, network) and errors on later
 * pages are thrown: a later page never restarts the list, which would repeat the items already shown.
 */
export const loadSearchablePage = async <T extends { id: string }>(
  plan: SearchPlan,
  cursor: Cursor | undefined,
  endpoints: PageEndpoints<T>,
): Promise<Page<T>> => {
  const { list, search, retrieve, matchesFilter, searchFields, check } = endpoints;
  if (plan.kind === "secret") return { data: [], hasMore: false };

  if (plan.kind === "retrieve") {
    try {
      const item = await retrieve(plan.id);
      check();
      // The status filter applies to an id lookup too: a failed charge doesn't show under "Succeeded".
      return { data: matchesFilter(item) ? [item] : [], hasMore: false };
    } catch (error) {
      if (isResourceMissing(error)) return { data: [], hasMore: false };
      throw error;
    }
  }

  const keep = (text: string) => (item: T) => matchesFilter(item) && matchesText(searchFields(item), text);

  const listPages = async (after: string | undefined, text: string): Promise<Page<T>> => {
    let next = after;
    for (let read = 0; ; read++) {
      const page = await list(buildListParams(next));
      check();
      const last = page.data.at(-1);
      const data = page.data.filter(keep(text));
      const hasMore = page.has_more && last !== undefined;
      next = last?.id;
      if (data.length > 0 || !hasMore || read + 1 >= MAX_FILTERED_PAGES) {
        return { data, hasMore, cursor: { mode: "list", after: next } };
      }
    }
  };

  if (cursor?.mode === "list" || plan.kind === "list") {
    const text = plan.kind === "list" ? plan.localText : plan.text;
    return listPages(cursor?.mode === "list" ? cursor.after : undefined, text);
  }

  try {
    let query = cursor?.mode === "search" ? cursor.query : null;
    if (!query && plan.kind === "customer_email") {
      const customerIds = await endpoints.searchCustomerIds(customerEmailQuery(plan.email));
      check();
      query = buildCustomerScopedQuery(customerIds, plan.groups);
      if (!query) return { data: [], hasMore: false };
    }
    if (!query && plan.kind === "search") query = plan.query;
    if (!query) return { data: [], hasMore: false };

    const localText = plan.kind === "search" ? plan.localText : "";
    let page = cursor?.mode === "search" ? cursor.page : undefined;
    for (let read = 0; ; read++) {
      const response = await search({ query, limit: STRIPE_PAGE_SIZE, ...(page ? { page } : {}) });
      check();
      const data = response.data.filter(keep(localText));
      const hasMore = response.has_more && Boolean(response.next_page);
      page = response.next_page ?? undefined;
      if (data.length > 0 || !hasMore || read + 1 >= MAX_FILTERED_PAGES) {
        // Nothing found on the first load: Search lags behind by up to a minute, so look through the listed items.
        if (!cursor && data.length === 0 && !hasMore && plan.kind === "search" && plan.listIfEmpty) {
          return listPages(undefined, plan.text);
        }
        return { data, hasMore, cursor: { mode: "search", query, page } };
      }
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (cursor || !isSearchFallbackError(error)) throw error;
    const raw = plan.kind === "search" && plan.raw === true;
    endpoints.onSearchFallback(error, raw);
    // A typed query means nothing to the client-side filter: show nothing rather than unrelated items.
    if (raw) return { data: [], hasMore: false };
    return listPages(undefined, plan.text);
  }
};
