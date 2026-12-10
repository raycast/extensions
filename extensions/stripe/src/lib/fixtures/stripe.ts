import type Stripe from "stripe";
import type { ChargeSource } from "@src/lib/mappers/charges";
import type { PaymentIntentSource } from "@src/lib/mappers/payment-intents";
import type { BalanceSource } from "@src/lib/mappers/balance";
import type { BalanceTransactionSource } from "@src/lib/mappers/balance-transactions";
import type { AccountSource } from "@src/lib/mappers/connected-accounts";
import type { EventSource } from "@src/lib/mappers/events";

/**
 * Typed Stripe fixtures for mapper tests. Each builder returns the subset of the Stripe object a mapper reads
 * (a `Pick` of the real SDK type), with realistic defaults; pass overrides for the case under test.
 */

const CREATED = 1_733_000_000;

const address = {
  line1: "1 Main St",
  line2: null,
  city: "Springfield",
  state: "IL",
  postal_code: "62701",
  country: "US",
} satisfies Stripe.Address;

const billingDetails = {
  address,
  email: "jenny@example.com",
  name: "Jenny Rosen",
  phone: null,
  tax_id: null,
} satisfies Stripe.Charge.BillingDetails;

export const chargeFixture = (overrides: Partial<ChargeSource> = {}): ChargeSource => ({
  id: "ch_123",
  amount: 2000,
  amount_captured: 2000,
  amount_refunded: 0,
  captured: true,
  currency: "usd",
  status: "succeeded",
  refunded: false,
  disputed: false,
  description: null,
  created: CREATED,
  billing_details: billingDetails,
  payment_intent: "pi_123",
  customer: "cus_123",
  receipt_url: "https://pay.stripe.com/receipts/ch_123",
  payment_method_details: {
    card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, country: "US" },
  },
  ...overrides,
});

export const paymentIntentFixture = (overrides: Partial<PaymentIntentSource> = {}): PaymentIntentSource => ({
  id: "pi_123",
  amount: 2000,
  amount_received: 2000,
  amount_capturable: 0,
  currency: "usd",
  status: "succeeded",
  description: null,
  created: CREATED,
  canceled_at: null,
  customer: "cus_123",
  payment_method: "pm_123",
  metadata: {},
  last_payment_error: null,
  ...overrides,
});

export const balanceFixture = (overrides: Partial<BalanceSource> = {}): BalanceSource => ({
  available: [{ amount: 123456, currency: "usd", source_types: { card: 100000, bank_account: 23456 } }],
  pending: [{ amount: 5000, currency: "jpy", source_types: { card: 5000 } }],
  connect_reserved: [],
  ...overrides,
});

export const balanceTransactionFixture = (
  overrides: Partial<BalanceTransactionSource> = {},
): BalanceTransactionSource => ({
  id: "txn_123",
  amount: 2000,
  fee: 88,
  net: 1912,
  currency: "usd",
  type: "charge",
  status: "available",
  description: null,
  created: CREATED,
  available_on: CREATED + 86_400 * 2,
  source: "ch_123",
  ...overrides,
});

export const accountFixture = (overrides: Partial<AccountSource> = {}): AccountSource => ({
  id: "acct_123",
  email: "owner@example.com",
  charges_enabled: true,
  payouts_enabled: true,
  type: "express",
  capabilities: { card_payments: "active", transfers: "active" },
  default_currency: "eur",
  country: "DE",
  created: CREATED,
  ...overrides,
});

export const eventFixture = (overrides: Partial<EventSource> = {}): EventSource => ({
  id: "evt_123",
  type: "charge.succeeded",
  created: CREATED,
  livemode: false,
  request: { id: "req_123" },
  data: { object: { id: "ch_123", object: "charge", amount: 2000, currency: "usd", status: "succeeded" } },
  ...overrides,
});
