import type Stripe from "stripe";

/**
 * The one Stripe API version this extension speaks. Used by the SDK client and by every raw `fetch`
 * (`Stripe-Version` header). It must equal the version the installed `stripe` SDK is typed for, so the
 * compiler flags a mismatch after an SDK upgrade. Do not hardcode a version anywhere else.
 */
export const STRIPE_API_VERSION: Stripe.LatestApiVersion = "2026-11-18.endive";

export const STRIPE_ENDPOINTS = {
  BALANCE: "balance",
  BALANCE_TRANSACTIONS: "balance_transactions",
  CHARGES: "charges",
  PAYMENT_INTENTS: "payment_intents",
  CONNECTED_ACCOUNTS: "accounts",
  EVENTS: "events",
};

export const QUICK_LINKS = {
  NEW_INVOICE: "https://invoice.new",
  NEW_PAYMENT: "https://payment.new",
  NEW_PRODUCT: "https://product.new",
  NEW_SUBSCRIPTION: "https://subscription.new",
};
