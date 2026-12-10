import { useCallback, useRef, useState } from "react";
import type Stripe from "stripe";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { isSameScope, useStripeClient, useStripeScope } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { STRIPE_PAGE_SIZE, buildListParams, type StripeListParams } from "@src/lib/pagination";
import { redactSecrets } from "@src/lib/redact-secrets";
import { assertScopeUnchanged } from "@src/lib/scope-guard";
import { buildCustomerScopedQuery, customerEmailQuery, matchesText, type SearchPlan } from "@src/lib/search";
import { parseStripeError } from "@src/utils/error-handling";

/** How many list or search pages one load may read to find a match when results are filtered client-side. */
const MAX_FILTERED_PAGES = 4;

type ListResponse<T> = { data: T[]; has_more: boolean };
type SearchResponse<T> = { data: T[]; has_more: boolean; next_page?: string | null };
type SearchParams = { query: string; limit: number; page?: string };

/** Position in the results: a list cursor, or a search page token with the query it belongs to. */
type Cursor = { mode: "list"; after?: string } | { mode: "search"; query: string; page?: string };
type Page<T> = { data: T[]; hasMore: boolean; cursor?: Cursor };

export type SearchableListOptions<T extends { id: string }> = {
  /** Cache key for the resource, e.g. "charges". */
  resource: string;
  /** Title Case name for error toasts, e.g. "Charges". */
  label: string;
  plan: SearchPlan;
  /** The status filter, always applied client-side too (the server query may have had to drop it). */
  matchesFilter: (item: T) => boolean;
  /** Text fields the client-side filter searches. */
  searchFields: (item: T) => Array<string | number | null | undefined>;
  list: (stripe: Stripe, params: StripeListParams) => Promise<ListResponse<T>>;
  search: (stripe: Stripe, params: SearchParams) => Promise<SearchResponse<T>>;
  retrieve: (stripe: Stripe, id: string) => Promise<T>;
};

const isResourceMissing = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  ((error as { code?: string }).code === "resource_missing" || (error as { statusCode?: number }).statusCode === 404);

const errorMessage = (error: unknown, scope: StripeScope) => redactSecrets(parseStripeError(error, scope.environment));

const errorKey = (scope: StripeScope, planKey: string) =>
  `${scope.profileId}:${scope.environment}:${scope.keyFingerprint}:${planKey}`;

/**
 * A read view's list that switches between the list endpoint and the Search API (see `planSearch`), keyed by
 * scope and plan and paginated either by `starting_after` or by search page tokens.
 *
 * Search is unavailable in some regions (India) and may reject a query: the view then falls back to listing and
 * filtering the loaded items client-side, and the error is shown once per query (`searchError`).
 */
export const useSearchableList = <T extends { id: string }>(options: SearchableListOptions<T>) => {
  const stripe = useStripeClient();
  const scope = useStripeScope();
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [searchErrors, setSearchErrors] = useState<Record<string, string>>({});
  const reported = useRef(new Set<string>());
  const planKey = JSON.stringify(options.plan);

  const reportSearchError = useCallback((key: string, error: unknown, requested: StripeScope) => {
    const message = errorMessage(error, requested);
    const toastKey = errorKey(requested, key);
    setSearchErrors((previous) => ({ ...previous, [toastKey]: message }));
    if (reported.current.has(toastKey)) return;
    reported.current.add(toastKey);
    void showFailureToast(new Error(message), { title: "Search Unavailable: Filtering Loaded Items" });
  }, []);

  const result = useCachedPromise(
    (resource: string, plan: SearchPlan, requested: StripeScope) =>
      async ({ cursor }: { cursor?: Cursor }): Promise<Page<T>> => {
        if (!stripe || plan.kind === "secret") return { data: [], hasMore: false };
        const { list, search, retrieve, matchesFilter, searchFields } = optionsRef.current;
        const check = () => assertScopeUnchanged(requested, scopeRef.current, isSameScope);
        check();

        if (plan.kind === "retrieve") {
          try {
            const item = await retrieve(stripe, plan.id);
            check();
            return { data: [item], hasMore: false };
          } catch (error) {
            if (isResourceMissing(error)) return { data: [], hasMore: false };
            throw error;
          }
        }

        const keep = (text: string) => (item: T) => matchesFilter(item) && matchesText(searchFields(item), text);

        const listPages = async (after: string | undefined, text: string): Promise<Page<T>> => {
          let next = after;
          for (let read = 0; ; read++) {
            const page = await list(stripe, buildListParams(next));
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
            const customers = await stripe.customers.search({ query: customerEmailQuery(plan.email), limit: 10 });
            check();
            query = buildCustomerScopedQuery(
              customers.data.map((customer) => customer.id),
              plan.groups,
            );
            if (!query) return { data: [], hasMore: false };
          }
          if (!query && plan.kind === "search") query = plan.query;
          if (!query) return { data: [], hasMore: false };

          const localText = plan.kind === "search" ? plan.localText : "";
          let page = cursor?.mode === "search" ? cursor.page : undefined;
          for (let read = 0; ; read++) {
            const response = await search(stripe, { query, limit: STRIPE_PAGE_SIZE, ...(page ? { page } : {}) });
            check();
            const data = response.data.filter(keep(localText));
            const hasMore = response.has_more && Boolean(response.next_page);
            page = response.next_page ?? undefined;
            if (data.length > 0 || !hasMore || read + 1 >= MAX_FILTERED_PAGES) {
              return { data, hasMore, cursor: { mode: "search", query, page } };
            }
          }
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") throw error;
          reportSearchError(JSON.stringify(plan), error, requested);
          return listPages(undefined, plan.text);
        }
      },
    [options.resource, options.plan, scope],
    {
      initialData: [],
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showFailureToast(new Error(errorMessage(error, scope)), { title: `Failed to Load ${options.label}` });
      },
    },
  );

  return { ...result, searchError: searchErrors[errorKey(scope, planKey)] ?? null };
};
