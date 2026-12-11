import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@src/enums";

/** Request settings for widget refreshes, which Raycast stops after a short time budget. */
export const WIDGET_CLIENT_OPTIONS = { timeout: 8000, maxNetworkRetries: 1 } as const;

/**
 * Creates a Stripe SDK client pinned to {@link STRIPE_API_VERSION}.
 *
 * This is the only place in the extension that may call `new Stripe(...)`. Commands get a client through
 * `useStripeClient()`; widgets and AI tools call this directly with the key of the profile they resolved. Widgets pass
 * {@link WIDGET_CLIENT_OPTIONS}: a shorter timeout and fewer retries than the SDK's defaults, so a slow request can't
 * use up a refresh's time budget.
 */
export const createStripeClient = (
  apiKey: string,
  options: { timeout?: number; maxNetworkRetries?: number } = {},
): Stripe =>
  new Stripe(apiKey, {
    apiVersion: STRIPE_API_VERSION,
    maxNetworkRetries: options.maxNetworkRetries ?? 2,
    ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
    appInfo: { name: "Raycast Stripe Extension", url: "https://www.raycast.com/pradeepb28/stripe" },
  });

/** A client for a widget refresh: {@link WIDGET_CLIENT_OPTIONS}. */
export const createWidgetStripeClient = (apiKey: string): Stripe => createStripeClient(apiKey, WIDGET_CLIENT_OPTIONS);
