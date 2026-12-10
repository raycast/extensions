import { useRef } from "react";
import type Stripe from "stripe";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useStripeClient } from "@src/hooks/use-stripe-client";
import { isSameScope, useStripeScope, type StripeScope } from "@src/hooks/use-stripe-scope";
import { buildListParams, toCursorPage, type CursorPage, type StripeListParams } from "@src/lib/pagination";
import { redactSecrets } from "@src/lib/redact-secrets";
import { assertScopeUnchanged } from "@src/lib/scope-guard";
import type { Environment } from "@src/types";
import { parseStripeError } from "@src/utils/error-handling";

/**
 * Data hooks for the read views. Both go through the SDK client from `useStripeClient()` (pinned to
 * `STRIPE_API_VERSION`, with retries) and cache by resource and scope (profile id, environment and a
 * fingerprint of the API key), so one account's data never shows under another, even after a profile's key is
 * swapped to another Stripe account. Failures show one toast (keys redacted); plain loads show none.
 *
 * A response that resolves after the scope changed is dropped (see `@src/lib/scope-guard`), so it is never
 * written to the new scope's cache.
 *
 * `keepPreviousData` is off on purpose: with it, switching profile or environment would keep showing the
 * previous account's data until the new request finishes.
 */

/** Cache key of a request: the resource and the scope it was made for. Never includes the API key. */
type CacheKey = { resource: string; scope: StripeScope };

const showLoadFailure = (error: Error, label: string, environment: Environment) =>
  showFailureToast(new Error(redactSecrets(parseStripeError(error, environment))), {
    title: `Failed to Load ${label}`,
  });

/**
 * The current scope, plus a ref that always holds the scope of the latest render. Fetchers compare against the
 * ref after each `await`, because their closure only knows the scope they were created in.
 */
const useScopeRef = () => {
  const scope = useStripeScope();
  const scopeRef = useRef(scope);
  // Updated during render on purpose: the abort in @raycast/utils runs in a later effect, and a response that
  // resolves in between must already see the new scope.
  scopeRef.current = scope;
  return { scope, scopeRef };
};

/**
 * Loads a single Stripe resource, e.g. the balance.
 *
 * @param resource - Cache key for the resource, e.g. "balance".
 * @param label - Title Case name for error toasts, e.g. "Balance".
 * @param fetchResource - Reads the resource with the active client.
 *
 * @example
 * const { isLoading, data } = useStripeApi("balance", "Balance", (stripe) => stripe.balance.retrieve());
 */
export const useStripeApi = <T>(resource: string, label: string, fetchResource: (stripe: Stripe) => Promise<T>) => {
  const stripe = useStripeClient();
  const { scope, scopeRef } = useScopeRef();

  return useCachedPromise(
    async ({ scope: requested }: CacheKey): Promise<T | undefined> => {
      if (!stripe) return undefined;
      assertScopeUnchanged(requested, scopeRef.current, isSameScope);
      const result = await fetchResource(stripe);
      assertScopeUnchanged(requested, scopeRef.current, isSameScope);
      return result;
    },
    [{ resource, scope }],
    {
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showLoadFailure(error, label, scope.environment);
      },
    },
  );
};

/**
 * Loads a Stripe list endpoint page by page (cursor pagination with `starting_after`). Pass the returned
 * `pagination` to the `List`.
 *
 * @param resource - Cache key for the list, e.g. "charges".
 * @param label - Title Case name for error toasts, e.g. "Charges".
 * @param fetchPage - Lists one page with the given params, e.g. `(stripe, params) => stripe.charges.list(params)`.
 */
export const useStripeList = <T extends { id: string }>(
  resource: string,
  label: string,
  fetchPage: (stripe: Stripe, params: StripeListParams) => Promise<{ data: T[]; has_more: boolean }>,
) => {
  const stripe = useStripeClient();
  const { scope, scopeRef } = useScopeRef();

  return useCachedPromise(
    ({ scope: requested }: CacheKey) =>
      async ({ cursor }: { cursor?: unknown }): Promise<CursorPage<T>> => {
        if (!stripe) return { data: [], hasMore: false };
        assertScopeUnchanged(requested, scopeRef.current, isSameScope);
        const page = await fetchPage(stripe, buildListParams(cursor));
        assertScopeUnchanged(requested, scopeRef.current, isSameScope);
        return toCursorPage(page);
      },
    [{ resource, scope }],
    {
      initialData: [],
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showLoadFailure(error, label, scope.environment);
      },
    },
  );
};
