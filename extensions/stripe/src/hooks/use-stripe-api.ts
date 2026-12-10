import type Stripe from "stripe";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useProfileContext } from "@src/hooks/use-profile-context";
import { useStripeClient } from "@src/hooks/use-stripe-client";
import { buildListParams, toCursorPage, type CursorPage, type StripeListParams } from "@src/lib/pagination";
import { redactSecrets } from "@src/lib/redact-secrets";
import type { Environment } from "@src/types";
import { parseStripeError } from "@src/utils/error-handling";

/**
 * Data hooks for the read views. Both go through the SDK client from `useStripeClient()` (pinned to
 * `STRIPE_API_VERSION`, with retries) and cache by resource, profile id and environment, so one account's data
 * never shows under another. Failures show one toast (keys redacted); plain loads show none.
 *
 * `keepPreviousData` is off on purpose: with it, switching profile or environment would keep showing the
 * previous account's data until the new request finishes.
 */

/** Cache key of a request: the resource, profile and environment it was made for. Never includes the API key. */
type CacheKey = { resource: string; profileId: string; environment: Environment };

const showLoadFailure = (error: Error, label: string, environment: Environment) =>
  showFailureToast(new Error(redactSecrets(parseStripeError(error, environment))), {
    title: `Failed to Load ${label}`,
  });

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
  const { activeProfile, activeEnvironment } = useProfileContext();
  // Only fetch when the client belongs to the profile and environment the cache entry is for.
  const clientMatches = (profileId: string, environment: Environment) =>
    profileId !== "" && profileId === activeProfile?.id && environment === activeEnvironment;

  return useCachedPromise(
    async ({ profileId, environment }: CacheKey): Promise<T | undefined> =>
      clientMatches(profileId, environment) && stripe ? fetchResource(stripe) : undefined,
    [{ resource, profileId: activeProfile?.id ?? "", environment: activeEnvironment }],
    {
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showLoadFailure(error, label, activeEnvironment);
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
  const { activeProfile, activeEnvironment } = useProfileContext();
  // Only fetch when the client belongs to the profile and environment the cache entry is for.
  const clientMatches = (profileId: string, environment: Environment) =>
    profileId !== "" && profileId === activeProfile?.id && environment === activeEnvironment;

  return useCachedPromise(
    ({ profileId, environment }: CacheKey) =>
      async ({ cursor }: { cursor?: unknown }): Promise<CursorPage<T>> =>
        clientMatches(profileId, environment) && stripe
          ? toCursorPage(await fetchPage(stripe, buildListParams(cursor)))
          : { data: [], hasMore: false },
    [{ resource, profileId: activeProfile?.id ?? "", environment: activeEnvironment }],
    {
      initialData: [],
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showLoadFailure(error, label, activeEnvironment);
      },
    },
  );
};
