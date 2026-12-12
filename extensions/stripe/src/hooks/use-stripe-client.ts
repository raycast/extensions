import { useMemo } from "react";
import type Stripe from "stripe";
import { useProfileContext } from "@src/hooks/use-profile-context";
import { getProfileKey } from "@src/lib/profiles";
import { createStripeClient } from "@src/lib/stripe-client";

/**
 * Stripe SDK client for the active profile and environment, or `null` when that combination has no key.
 * Memoized per key, so switching profile or environment returns a new client.
 */
export const useStripeClient = (): Stripe | null => {
  const { activeProfile, activeEnvironment } = useProfileContext();

  const apiKey = getProfileKey(activeProfile, activeEnvironment);

  return useMemo(() => (apiKey ? createStripeClient(apiKey) : null), [apiKey]);
};
