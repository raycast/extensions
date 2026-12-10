import { useCallback, useRef, useState } from "react";
import type Stripe from "stripe";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { isSameScope, useStripeClient, useStripeScope } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import {
  loadSearchablePage,
  type Cursor,
  type ListResponse,
  type Page,
  type SearchParams,
  type SearchResponse,
} from "@src/components/search/load-searchable-page";
import type { StripeListParams } from "@src/lib/pagination";
import { redactSecrets } from "@src/lib/redact-secrets";
import { assertScopeUnchanged } from "@src/lib/scope-guard";
import type { SearchPlan } from "@src/lib/search";
import { parseStripeError } from "@src/utils/error-handling";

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

const errorMessage = (error: unknown, scope: StripeScope) => redactSecrets(parseStripeError(error, scope.environment));

const errorKey = (scope: StripeScope, planKey: string) =>
  `${scope.profileId}:${scope.environment}:${scope.keyFingerprint}:${planKey}`;

/**
 * A read view's list that switches between the list endpoint and the Search API (see `planSearch`), keyed by
 * scope and plan and paginated either by `starting_after` or by search page tokens.
 *
 * Search is unavailable in some regions (India) and may reject a query: on the first page the view then falls back
 * to listing and filtering the loaded items client-side, and the error is shown once per query (`searchError`).
 * A query the user typed in search syntax cannot be filtered client-side: it then shows nothing and
 * `queryNeedsSearch` is true. Other errors (authentication, permissions, network) and errors on later pages are
 * thrown, never hidden behind a fallback, and later pages never restart the list (that would repeat items).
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

  const reportSearchError = useCallback((key: string, error: unknown, requested: StripeScope, raw: boolean) => {
    const message = errorMessage(error, requested);
    const toastKey = errorKey(requested, key);
    setSearchErrors((previous) => ({ ...previous, [toastKey]: message }));
    if (reported.current.has(toastKey)) return;
    reported.current.add(toastKey);
    void showFailureToast(new Error(message), {
      title: raw ? "Search Unavailable" : "Search Unavailable: Filtering Loaded Items",
    });
  }, []);

  const result = useCachedPromise(
    (resource: string, plan: SearchPlan, requested: StripeScope) =>
      async ({ cursor }: { cursor?: Cursor }): Promise<Page<T>> => {
        if (!stripe) return { data: [], hasMore: false };
        const { list, search, retrieve, matchesFilter, searchFields } = optionsRef.current;
        const check = () => assertScopeUnchanged(requested, scopeRef.current, isSameScope);
        check();
        return loadSearchablePage(plan, cursor, {
          list: (params) => list(stripe, params),
          search: (params) => search(stripe, params),
          retrieve: (id) => retrieve(stripe, id),
          searchCustomerIds: async (query) =>
            (await stripe.customers.search({ query, limit: 10 })).data.map((customer) => customer.id),
          matchesFilter,
          searchFields,
          check,
          onSearchFallback: (error, raw) => reportSearchError(JSON.stringify(plan), error, requested, raw),
        });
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

  const searchError = searchErrors[errorKey(scope, planKey)] ?? null;
  const queryNeedsSearch = searchError !== null && options.plan.kind === "search" && options.plan.raw === true;
  return { ...result, searchError, queryNeedsSearch };
};
