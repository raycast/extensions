import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@src/enums";

/**
 * Creates a Stripe SDK client pinned to {@link STRIPE_API_VERSION}.
 *
 * This is the only place in the extension that may call `new Stripe(...)`. Commands get a client through
 * `useStripeClient()`; widgets and AI tools call this directly with the key of the profile they resolved.
 */
export const createStripeClient = (apiKey: string): Stripe =>
  new Stripe(apiKey, {
    apiVersion: STRIPE_API_VERSION,
    maxNetworkRetries: 2,
    appInfo: { name: "Raycast Stripe Extension", url: "https://www.raycast.com/pradeepb28/stripe" },
  });
