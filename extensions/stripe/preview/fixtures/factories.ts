/**
 * Factories that build complete, type-checked Stripe objects for the preview harness.
 *
 * Every factory returns a full `Stripe.*` object: required fields get realistic defaults and callers override what the
 * scenario needs. `npx tsc -p preview` checks them against the installed `stripe` SDK types, so an SDK upgrade that
 * changes an object's shape shows up here.
 */
import type Stripe from "stripe";

/** Fixed "now" so screenshots are reproducible: 10 Dec 2026, 09:30 UTC. */
export const NOW = Math.floor(Date.UTC(2026, 11, 10, 9, 30) / 1000);
export const DAY = 24 * 60 * 60;
export const ago = (days: number, hours = 0) => NOW - Math.round(days * DAY + hours * 3600);
export const inDays = (days: number) => NOW + Math.round(days * DAY);

export type FixtureContext = { livemode: boolean };

type Card = Stripe.Charge.PaymentMethodDetails.Card;

export const cardDetails = (brand: string, last4: string, country: string, overrides: Partial<Card> = {}): Card => ({
  amount_authorized: null,
  authorization_code: null,
  brand,
  checks: { address_line1_check: null, address_postal_code_check: "pass", cvc_check: "pass" },
  country,
  electronic_commerce_indicator: null,
  exp_month: 8,
  exp_year: 2029,
  fingerprint: `fp_${last4}${country}`,
  funding: "credit",
  installments: null,
  last4,
  mandate: null,
  network: brand,
  network_token: null,
  network_transaction_id: null,
  regulated_status: "unregulated",
  three_d_secure: null,
  transaction_link_id: null,
  wallet: null,
  ...overrides,
});

export type ChargeInput = Partial<Stripe.Charge> & {
  id: string;
  amount: number;
  currency: string;
  created: number;
  card?: Card;
};

export const charge = (ctx: FixtureContext, input: ChargeInput): Stripe.Charge => {
  const { card, ...overrides } = input;
  const status = overrides.status ?? "succeeded";
  return {
    object: "charge",
    amount_captured: status === "succeeded" ? input.amount : 0,
    amount_refunded: 0,
    application: null,
    application_fee: null,
    application_fee_amount: null,
    balance_transaction: status === "succeeded" ? `txn_${input.id.slice(3)}` : null,
    billing_details: { address: null, email: null, name: null, phone: null, tax_id: null },
    calculated_statement_descriptor: "ACME GMBH",
    captured: status === "succeeded",
    customer: null,
    description: null,
    disputed: false,
    failure_balance_transaction: null,
    failure_code: null,
    failure_message: null,
    fraud_details: {},
    livemode: ctx.livemode,
    metadata: {},
    on_behalf_of: null,
    outcome: {
      advice_code: null,
      network_advice_code: null,
      network_decline_code: null,
      network_status: status === "failed" ? "declined_by_network" : "approved_by_network",
      reason: null,
      risk_level: "normal",
      risk_score: 18,
      seller_message:
        status === "failed" ? "The bank did not return any further details with this decline." : "Payment complete.",
      type: status === "failed" ? "issuer_declined" : "authorized",
    },
    paid: status === "succeeded",
    payment_intent: `pi_${input.id.slice(3)}`,
    payment_method: `pm_${input.id.slice(3)}`,
    payment_method_details: card ? { type: "card", card } : null,
    receipt_email: null,
    receipt_number: null,
    receipt_url: status === "succeeded" ? `https://pay.stripe.com/receipts/payment/${input.id}` : null,
    refunded: false,
    refunds: null,
    review: null,
    shipping: null,
    source: null,
    source_transfer: null,
    statement_descriptor: null,
    statement_descriptor_suffix: null,
    status,
    transfer_data: null,
    transfer_group: null,
    ...overrides,
  };
};

export const paymentIntent = (
  ctx: FixtureContext,
  input: Partial<Stripe.PaymentIntent> & { id: string; amount: number; currency: string; created: number },
): Stripe.PaymentIntent => ({
  object: "payment_intent",
  allowed_payment_method_types: null,
  amount_capturable: 0,
  amount_received: input.status === "succeeded" ? input.amount : 0,
  application: null,
  application_fee_amount: null,
  automatic_payment_methods: { allow_redirects: "always", enabled: true },
  canceled_at: null,
  cancellation_reason: null,
  capture_method: "automatic_async",
  client_secret: `${input.id}_secret_preview`,
  confirmation_method: "automatic",
  customer: null,
  customer_account: null,
  description: null,
  excluded_payment_method_types: null,
  last_payment_error: null,
  latest_charge: null,
  livemode: ctx.livemode,
  managed_payments: null,
  metadata: {},
  next_action: null,
  on_behalf_of: null,
  payment_method: null,
  payment_method_configuration_details: null,
  payment_method_options: null,
  payment_method_types: ["card"],
  payment_record: null,
  processing: null,
  receipt_email: null,
  review: null,
  setup_future_usage: null,
  shipping: null,
  source: null,
  statement_descriptor: null,
  statement_descriptor_suffix: null,
  status: "succeeded",
  transfer_group: null,
  ...input,
});

export const customer = (
  ctx: FixtureContext,
  input: Partial<Stripe.Customer> & { id: string; created: number },
): Stripe.Customer => ({
  object: "customer",
  address: null,
  balance: 0,
  currency: null,
  default_source: null,
  delinquent: false,
  description: null,
  email: null,
  invoice_prefix: input.id.slice(4, 12).toUpperCase(),
  invoice_settings: { custom_fields: null, default_payment_method: null, footer: null, rendering_options: null },
  livemode: ctx.livemode,
  metadata: {},
  name: null,
  next_invoice_sequence: 4,
  phone: null,
  preferred_locales: [],
  shipping: null,
  tax_exempt: "none",
  test_clock: null,
  ...input,
});

export const product = (
  ctx: FixtureContext,
  input: Partial<Stripe.Product> & { id: string; name: string },
): Stripe.Product => ({
  object: "product",
  active: true,
  created: ago(400),
  default_price: null,
  description: null,
  images: [],
  livemode: ctx.livemode,
  marketing_features: [],
  metadata: {},
  package_dimensions: null,
  shippable: null,
  statement_descriptor: null,
  tax_code: null,
  tax_details: null,
  type: "service",
  unit_label: null,
  updated: ago(30),
  url: null,
  ...input,
});

export const price = (
  ctx: FixtureContext,
  input: Partial<Stripe.Price> & { id: string; product: string; currency: string; unit_amount: number },
): Stripe.Price => ({
  object: "price",
  active: true,
  billing_scheme: "per_unit",
  created: ago(400),
  custom_unit_amount: null,
  livemode: ctx.livemode,
  lookup_key: null,
  metadata: {},
  nickname: null,
  recurring: null,
  tax_behavior: "exclusive",
  tiers_mode: null,
  transform_quantity: null,
  type: input.recurring ? "recurring" : "one_time",
  unit_amount_decimal: null,
  ...input,
});

export const monthly: Stripe.Price.Recurring = {
  interval: "month",
  interval_count: 1,
  meter: null,
  trial_period_days: null,
  usage_type: "licensed",
};

export const yearly: Stripe.Price.Recurring = { ...monthly, interval: "year" };

const planFromPrice = (p: Stripe.Price): Stripe.Plan => ({
  id: p.id,
  object: "plan",
  active: p.active,
  amount: p.unit_amount,
  amount_decimal: null,
  billing_scheme: "per_unit",
  created: p.created,
  currency: p.currency,
  interval: p.recurring?.interval ?? "month",
  interval_count: p.recurring?.interval_count ?? 1,
  livemode: p.livemode,
  metadata: {},
  meter: null,
  nickname: p.nickname,
  product: p.product,
  tiers_mode: null,
  transform_usage: null,
  trial_period_days: null,
  usage_type: "licensed",
});

export const subscription = (
  ctx: FixtureContext,
  input: Partial<Stripe.Subscription> & {
    id: string;
    customer: string;
    price: Stripe.Price;
    created: number;
    periodStart: number;
    periodEnd: number;
    quantity?: number;
  },
): Stripe.Subscription => {
  const { price: p, periodStart, periodEnd, quantity = 1, ...overrides } = input;
  const item: Stripe.SubscriptionItem = {
    id: `si_${input.id.slice(4)}`,
    object: "subscription_item",
    billing_thresholds: null,
    created: input.created,
    current_period_end: periodEnd,
    current_period_start: periodStart,
    current_trial: null,
    discounts: [],
    metadata: {},
    plan: planFromPrice(p),
    price: p,
    quantity,
    subscription: input.id,
    tax_rates: [],
  };
  return {
    object: "subscription",
    application: null,
    application_fee_percent: null,
    automatic_tax: { disabled_reason: null, enabled: false, liability: null },
    billing_cycle_anchor: periodStart,
    billing_cycle_anchor_config: null,
    billing_mode: { flexible: null, type: "flexible", updated_at: input.created },
    billing_schedules: [],
    billing_thresholds: null,
    cancel_at: null,
    cancel_at_period_end: false,
    canceled_at: null,
    cancellation_details: { comment: null, feedback: null, feedback_option: null, reason: null },
    collection_method: "charge_automatically",
    currency: p.currency,
    customer_account: null,
    days_until_due: null,
    default_payment_method: null,
    default_source: null,
    default_tax_rates: [],
    description: null,
    discounts: [],
    ended_at: null,
    invoice_settings: {
      account_tax_ids: null,
      custom_fields: null,
      description: null,
      footer: null,
      issuer: { type: "self" },
    },
    items: { object: "list", data: [item], has_more: false, url: `/v1/subscription_items?subscription=${input.id}` },
    latest_invoice: null,
    livemode: ctx.livemode,
    managed_payments: null,
    metadata: {},
    next_pending_invoice_item_invoice: null,
    on_behalf_of: null,
    pause_collection: null,
    payment_settings: null,
    pending_invoice_item_interval: null,
    pending_setup_intent: null,
    pending_update: null,
    schedule: null,
    start_date: input.created,
    status: "active",
    test_clock: null,
    transfer_data: null,
    trial_end: null,
    trial_settings: null,
    trial_start: null,
    ...overrides,
  };
};

export const invoice = (
  ctx: FixtureContext,
  input: Partial<Stripe.Invoice> & {
    id: string;
    customer: Stripe.Customer;
    currency: string;
    total: number;
    created: number;
    subscription?: string;
    chargeId?: string;
    paymentIntentId?: string;
  },
): Stripe.Invoice => {
  const { customer: c, subscription: subId, chargeId, paymentIntentId, ...overrides } = input;
  const status = overrides.status ?? "paid";
  const paid = status === "paid" ? input.total : 0;
  const payments: Stripe.InvoicePayment[] = paymentIntentId
    ? [
        {
          id: `inpay_${input.id.slice(3)}`,
          object: "invoice_payment",
          amount_paid: paid || null,
          amount_requested: input.total,
          created: input.created,
          currency: input.currency,
          invoice: input.id,
          is_default: true,
          livemode: ctx.livemode,
          payment: { type: chargeId ? "charge" : "payment_intent", charge: chargeId, payment_intent: paymentIntentId },
          status: status === "paid" ? "paid" : "open",
          status_transitions: { canceled_at: null, paid_at: status === "paid" ? input.created + 60 : null },
        },
      ]
    : [];
  return {
    object: "invoice",
    account_country: "CH",
    account_name: "Acme GmbH",
    account_tax_ids: null,
    amount_due: input.total,
    amount_overpaid: 0,
    amount_paid: paid,
    amount_remaining: input.total - paid,
    amount_shipping: 0,
    application: null,
    attempt_count: status === "paid" ? 1 : 0,
    attempted: status !== "draft",
    auto_advance: status !== "paid",
    automatic_tax: { disabled_reason: null, enabled: false, liability: null, provider: null, status: null },
    automatically_finalizes_at: null,
    billing_reason: subId ? "subscription_cycle" : "manual",
    collection_method: "charge_automatically",
    custom_fields: null,
    customer: c.id,
    customer_account: null,
    customer_address: null,
    customer_email: c.email,
    customer_name: c.name ?? null,
    customer_phone: null,
    customer_shipping: null,
    customer_tax_exempt: "none",
    customer_tax_ids: [],
    default_payment_method: null,
    default_source: null,
    default_tax_rates: [],
    description: null,
    discounts: [],
    due_date: null,
    effective_at: input.created,
    ending_balance: 0,
    footer: null,
    from_invoice: null,
    hosted_invoice_url: `https://invoice.stripe.com/i/acct_preview/${input.id}`,
    invoice_pdf: `https://pay.stripe.com/invoice/acct_preview/${input.id}/pdf`,
    issuer: { type: "self" },
    last_finalization_error: null,
    latest_revision: null,
    lines: { object: "list", data: [], has_more: false, url: `/v1/invoices/${input.id}/lines` },
    livemode: ctx.livemode,
    metadata: {},
    next_payment_attempt: null,
    number: `${(c.invoice_prefix ?? "INV").toUpperCase()}-0003`,
    on_behalf_of: null,
    parent: subId
      ? {
          type: "subscription_details",
          quote_details: null,
          subscription_details: { metadata: {}, subscription: subId },
        }
      : null,
    payment_settings: { default_mandate: null, payment_method_options: null, payment_method_types: null },
    payments: { object: "list", data: payments, has_more: false, url: `/v1/invoice_payments?invoice=${input.id}` },
    period_end: input.created,
    period_start: input.created - 30 * DAY,
    post_payment_credit_notes_amount: 0,
    pre_payment_credit_notes_amount: 0,
    receipt_number: null,
    rendering: null,
    shipping_cost: null,
    shipping_details: null,
    starting_balance: 0,
    statement_descriptor: null,
    status,
    status_transitions: {
      finalized_at: input.created,
      marked_uncollectible_at: null,
      paid_at: status === "paid" ? input.created + 60 : null,
      voided_at: null,
    },
    subtotal: input.total,
    subtotal_excluding_tax: input.total,
    test_clock: null,
    total_discount_amounts: [],
    total_excluding_tax: input.total,
    total_pretax_credit_amounts: [],
    total_taxes: [],
    webhooks_delivered_at: input.created,
    ...overrides,
  };
};

export const balanceTransaction = (
  input: Partial<Stripe.BalanceTransaction> & {
    id: string;
    amount: number;
    fee?: number;
    currency: string;
    created: number;
    type: Stripe.BalanceTransaction.Type;
  },
): Stripe.BalanceTransaction => {
  const fee = input.fee ?? 0;
  return {
    object: "balance_transaction",
    available_on: input.created + 2 * DAY,
    balance_type: "payments",
    description: null,
    exchange_rate: null,
    fee_details: fee
      ? [
          {
            amount: fee,
            application: null,
            currency: input.currency,
            description: "Stripe processing fees",
            type: "stripe_fee",
          },
        ]
      : [],
    net: input.amount - fee,
    reporting_category: input.type === "payout" ? "payout" : input.type === "refund" ? "refund" : "charge",
    source: null,
    status: input.created + 2 * DAY < NOW ? "available" : "pending",
    ...input,
    fee,
  };
};

export const payout = (
  ctx: FixtureContext,
  input: Partial<Stripe.Payout> & {
    id: string;
    amount: number;
    currency: string;
    created: number;
    arrival_date: number;
  },
): Stripe.Payout => ({
  object: "payout",
  application_fee: null,
  application_fee_amount: null,
  automatic: true,
  balance_transaction: `txn_${input.id.slice(3)}`,
  description: "STRIPE PAYOUT",
  destination: "ba_1PrevBankAcct",
  failure_balance_transaction: null,
  failure_code: null,
  failure_message: null,
  livemode: ctx.livemode,
  metadata: {},
  method: "standard",
  original_payout: null,
  payout_method: null,
  reconciliation_status: "completed",
  reversed_by: null,
  source_type: "card",
  statement_descriptor: null,
  status: "paid",
  trace_id: null,
  type: "bank_account",
  ...input,
});

const emptyEvidence: Stripe.Dispute.Evidence = {
  access_activity_log: null,
  appeal: null,
  billing_address: null,
  cancellation_policy: null,
  cancellation_policy_disclosure: null,
  cancellation_rebuttal: null,
  customer_communication: null,
  customer_email_address: null,
  customer_name: null,
  customer_purchase_ip: null,
  customer_signature: null,
  duplicate_charge_documentation: null,
  duplicate_charge_explanation: null,
  duplicate_charge_id: null,
  enhanced_evidence: {},
  product_description: null,
  receipt: null,
  refund_policy: null,
  refund_policy_disclosure: null,
  refund_refusal_explanation: null,
  service_date: null,
  service_documentation: null,
  shipping_address: null,
  shipping_carrier: null,
  shipping_date: null,
  shipping_documentation: null,
  shipping_tracking_number: null,
  uncategorized_file: null,
  uncategorized_text: null,
};

export const dispute = (
  ctx: FixtureContext,
  input: Partial<Stripe.Dispute> & {
    id: string;
    charge: string;
    amount: number;
    currency: string;
    created: number;
    dueBy: number | null;
  },
): Stripe.Dispute => {
  const { dueBy, ...overrides } = input;
  return {
    object: "dispute",
    balance_transactions: [],
    enhanced_eligibility_types: [],
    evidence: emptyEvidence,
    evidence_details: {
      due_by: dueBy,
      enhanced_eligibility: {},
      has_evidence: false,
      past_due: dueBy !== null && dueBy < NOW,
      submission_count: 0,
      submission_method: "manual",
    },
    intended_submission_method: null,
    is_charge_refundable: false,
    livemode: ctx.livemode,
    metadata: {},
    payment_intent: `pi_${input.charge.slice(3)}`,
    payment_method_details: undefined,
    reason: "fraudulent",
    status: "needs_response",
    ...overrides,
  };
};

export const refund = (
  input: Partial<Stripe.Refund> & { id: string; charge: string; amount: number; currency: string; created: number },
): Stripe.Refund => ({
  object: "refund",
  application: null,
  balance_transaction: `txn_${input.id.slice(3)}`,
  customer: null,
  customer_account: null,
  metadata: {},
  payment_intent: `pi_${input.charge.slice(3)}`,
  payment_method: null,
  reason: "requested_by_customer",
  receipt_number: null,
  source_transfer_reversal: null,
  status: "succeeded",
  transfer_reversal: null,
  ...input,
});

export const coupon = (
  ctx: FixtureContext,
  input: Partial<Stripe.Coupon> & { id: string; created: number },
): Stripe.Coupon => ({
  object: "coupon",
  amount_off: null,
  currency: null,
  duration: "once",
  duration_in_months: null,
  livemode: ctx.livemode,
  max_redemptions: null,
  metadata: {},
  name: null,
  percent_off: null,
  redeem_by: null,
  times_redeemed: 0,
  valid: true,
  ...input,
});

export const paymentLink = (
  ctx: FixtureContext,
  input: Partial<Stripe.PaymentLink> & { id: string; currency: string },
): Stripe.PaymentLink => ({
  object: "payment_link",
  active: true,
  after_completion: { type: "hosted_confirmation", hosted_confirmation: { custom_message: null } },
  allow_promotion_codes: false,
  application: null,
  application_fee_amount: null,
  application_fee_percent: null,
  automatic_tax: { enabled: false, liability: null },
  billing_address_collection: "auto",
  consent_collection: null,
  custom_fields: [],
  custom_text: { after_submit: null, shipping_address: null, submit: null, terms_of_service_acceptance: null },
  customer_creation: "if_required",
  inactive_message: null,
  invoice_creation: null,
  livemode: ctx.livemode,
  managed_payments: null,
  metadata: {},
  on_behalf_of: null,
  payment_intent_data: null,
  payment_method_collection: "always",
  payment_method_options: null,
  payment_method_types: null,
  phone_number_collection: { enabled: false },
  restrictions: null,
  shipping_address_collection: null,
  shipping_options: [],
  submit_type: "auto",
  subscription_data: null,
  tax_id_collection: { enabled: false, required: "never" },
  transfer_data: null,
  url: `https://buy.stripe.com/test_${input.id.slice(6)}`,
  ...input,
});

export const account = (
  input: Partial<Stripe.Account> & { id: string; type: Stripe.Account.Type },
): Stripe.Account => ({
  object: "account",
  charges_enabled: true,
  details_submitted: true,
  email: null,
  payouts_enabled: true,
  ...input,
});

export const event = (
  ctx: FixtureContext,
  input: {
    id: string;
    type: Stripe.Event.Type;
    created: number;
    object: { id?: string; object: string } & object;
    previous?: object;
  },
): Stripe.Event =>
  ({
    id: input.id,
    object: "event",
    api_version: "2026-11-18.endive",
    context: undefined,
    created: input.created,
    data: { object: input.object, ...(input.previous ? { previous_attributes: input.previous } : {}) },
    livemode: ctx.livemode,
    pending_webhooks: 0,
    request: { id: `req_${input.id.slice(4, 18)}`, idempotency_key: null },
    type: input.type,
    // Stripe.Event is a discriminated union over `type`; the data object is built from the same fixtures, so the cast
    // only skips re-proving that each type matches its object.
  }) as unknown as Stripe.Event;
