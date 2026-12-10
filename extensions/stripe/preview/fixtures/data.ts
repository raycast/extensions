/**
 * The fixture "Stripe account" the preview harness serves: customers in CHF, EUR, USD and JPY, charges in every state
 * the UI distinguishes, subscriptions active/trialing/past_due/canceled (one set to cancel at period end), open disputes
 * with evidence deadlines, pending/in-transit/failed payouts, and the events that tie them together.
 *
 * `buildStore` returns one store per environment: Test mode has the same shape with `livemode: false` and fewer
 * objects, so a screenshot shows which environment it came from. Test mode has no pending or in-transit payout, so the
 * Balance widget renders the expected payout from the schedule (`--env test`); Live shows the created ones.
 */
import type Stripe from "stripe";
import {
  NOW,
  ago,
  inDays,
  account,
  balanceTransaction,
  cardDetails,
  charge,
  coupon,
  customer,
  dispute,
  event,
  invoice,
  monthly,
  paymentIntent,
  paymentLink,
  payout,
  price,
  product,
  refund,
  subscription,
  yearly,
  type FixtureContext,
} from "./factories";

export type FixtureStore = {
  balance: Stripe.Balance;
  charges: Stripe.Charge[];
  payment_intents: Stripe.PaymentIntent[];
  customers: Stripe.Customer[];
  subscriptions: Stripe.Subscription[];
  invoices: Stripe.Invoice[];
  products: Stripe.Product[];
  prices: Stripe.Price[];
  balance_transactions: Stripe.BalanceTransaction[];
  payouts: Stripe.Payout[];
  disputes: Stripe.Dispute[];
  refunds: Stripe.Refund[];
  coupons: Stripe.Coupon[];
  payment_links: Stripe.PaymentLink[];
  accounts: Stripe.Account[];
  events: Stripe.Event[];
};

export const buildStore = (environment: "test" | "live"): FixtureStore => {
  const ctx: FixtureContext = { livemode: environment === "live" };

  // ---------------------------------------------------------------- customers
  const lena = customer(ctx, {
    id: "cus_RkLenaMuller01",
    created: ago(412),
    name: "Lena Müller",
    email: "lena@alpenhaus.ch",
    currency: "chf",
    address: {
      city: "Zürich",
      country: "CH",
      line1: "Bahnhofstrasse 21",
      line2: null,
      postal_code: "8001",
      state: null,
    },
  });
  const jonas = customer(ctx, {
    id: "cus_RkJonasWeber02",
    created: ago(380),
    name: "Jonas Weber",
    email: "jonas.weber@weber-werkstatt.de",
    currency: "eur",
  });
  const sarah = customer(ctx, {
    id: "cus_RkSarahChen003",
    created: ago(9),
    name: "Sarah Chen",
    email: "sarah@brightlabs.io",
    currency: "usd",
  });
  const yuki = customer(ctx, {
    id: "cus_RkYukiTanaka04",
    created: ago(201),
    name: "Yuki Tanaka",
    email: "yuki@tanaka-design.jp",
    currency: "jpy",
  });
  const marco = customer(ctx, {
    id: "cus_RkMarcoRossi05",
    created: ago(160),
    name: "Marco Rossi",
    email: "marco@rossi-studio.it",
    currency: "eur",
    delinquent: true,
  });
  const olivia = customer(ctx, {
    id: "cus_RkOliviaBrown6",
    created: ago(530),
    name: "Olivia Brown",
    email: "olivia.brown@northwind.com",
    currency: "usd",
  });
  const acme = customer(ctx, {
    id: "cus_RkAcmeCorp0007",
    created: ago(95),
    name: null,
    email: "billing@acme-corp.com",
    currency: "usd",
  });
  const noEmail = customer(ctx, { id: "cus_RkWalkIn000008", created: ago(3), name: "Walk-in Customer" });

  // ---------------------------------------------------------------- catalogue
  const pro = product(ctx, { id: "prod_RkProPlan", name: "Pro Plan", description: "For growing teams" });
  const team = product(ctx, { id: "prod_RkTeamPlan", name: "Team Plan", description: "Up to 25 seats" });
  const starter = product(ctx, { id: "prod_RkStarter", name: "Starter", description: "Solo creators" });
  const workshop = product(ctx, {
    id: "prod_RkWorkshop",
    name: "Onboarding Workshop",
    description: "Half-day remote session",
  });
  const archived = product(ctx, { id: "prod_RkLegacy", name: "Legacy Plan (2023)", active: false });

  const proChf = price(ctx, {
    id: "price_RkProChfMonthly",
    product: pro.id,
    currency: "chf",
    unit_amount: 4900,
    recurring: monthly,
    nickname: "Pro monthly CHF",
  });
  const proUsd = price(ctx, {
    id: "price_RkProUsdMonthly",
    product: pro.id,
    currency: "usd",
    unit_amount: 4900,
    recurring: monthly,
    nickname: "Pro monthly USD",
  });
  const proUsdYear = price(ctx, {
    id: "price_RkProUsdYearly",
    product: pro.id,
    currency: "usd",
    unit_amount: 49000,
    recurring: yearly,
    nickname: "Pro yearly USD",
  });
  const teamEur = price(ctx, {
    id: "price_RkTeamEurMonthly",
    product: team.id,
    currency: "eur",
    unit_amount: 19900,
    recurring: monthly,
    nickname: "Team monthly EUR",
  });
  const starterJpy = price(ctx, {
    id: "price_RkStarterJpy",
    product: starter.id,
    currency: "jpy",
    unit_amount: 980,
    recurring: monthly,
    nickname: "Starter monthly JPY",
  });
  const workshopUsd = price(ctx, {
    id: "price_RkWorkshopUsd",
    product: workshop.id,
    currency: "usd",
    unit_amount: 150000,
  });
  pro.default_price = proUsd.id;
  team.default_price = teamEur.id;
  starter.default_price = starterJpy.id;
  workshop.default_price = workshopUsd.id;

  // ---------------------------------------------------------------- charges
  const visa = (last4 = "4242", country = "US") => cardDetails("visa", last4, country);
  const mc = (last4 = "4444", country = "DE") => cardDetails("mastercard", last4, country);
  const amex = cardDetails("amex", "8431", "US");
  const billing = (c: Stripe.Customer): Stripe.Charge.BillingDetails => ({
    address: c.address ?? null,
    email: c.email,
    name: c.name ?? null,
    phone: null,
    tax_id: null,
  });

  const chLena = charge(ctx, {
    id: "ch_3RkLenaPro0001",
    amount: 4900,
    currency: "chf",
    created: ago(0, 2),
    customer: lena.id,
    description: "Subscription update · Pro Plan",
    billing_details: billing(lena),
    card: cardDetails("visa", "1881", "CH"),
  });
  const chChfLarge = charge(ctx, {
    id: "ch_3RkLenaAnnual02",
    amount: 125000,
    currency: "chf",
    created: ago(1, 5),
    customer: lena.id,
    description: "Annual license · 25 seats",
    billing_details: billing(lena),
    card: cardDetails("visa", "1881", "CH"),
  });
  const chSarah = charge(ctx, {
    id: "ch_3RkSarahWorkshop",
    amount: 150000,
    currency: "usd",
    created: ago(0, 6),
    customer: sarah.id,
    description: "Onboarding Workshop",
    billing_details: billing(sarah),
    card: amex,
  });
  const chMarcoFailed = charge(ctx, {
    id: "ch_3RkMarcoTeamFail",
    amount: 19900,
    currency: "eur",
    created: ago(0, 9),
    customer: marco.id,
    status: "failed",
    description: "Subscription update · Team Plan",
    failure_code: "card_declined",
    failure_message: "Your card has insufficient funds.",
    billing_details: billing(marco),
    card: mc("0341", "IT"),
  });
  const chOliviaRefunded = charge(ctx, {
    id: "ch_3RkOliviaRefund1",
    amount: 4900,
    currency: "usd",
    created: ago(3),
    customer: olivia.id,
    description: "Pro Plan · Nov 2026",
    refunded: true,
    amount_refunded: 4900,
    billing_details: billing(olivia),
    card: visa("4242", "US"),
  });
  const chJonasPartial = charge(ctx, {
    id: "ch_3RkJonasPartial1",
    amount: 39800,
    currency: "eur",
    created: ago(4),
    customer: jonas.id,
    description: "Team Plan · 2 seats",
    amount_refunded: 19900,
    billing_details: billing(jonas),
    card: mc("4444", "DE"),
  });
  const chAcmeDisputed = charge(ctx, {
    id: "ch_3RkAcmeDisputed1",
    amount: 89900,
    currency: "usd",
    created: ago(18),
    customer: acme.id,
    description: "Enterprise add-on",
    disputed: true,
    billing_details: billing(acme),
    card: visa("0259", "US"),
  });
  const chYuki = charge(ctx, {
    id: "ch_3RkYukiStarter01",
    amount: 980,
    currency: "jpy",
    created: ago(2, 3),
    customer: yuki.id,
    description: "Starter · 12月",
    billing_details: billing(yuki),
    card: cardDetails("jcb", "0505", "JP"),
  });
  const chYukiFailed = charge(ctx, {
    id: "ch_3RkYukiFailed002",
    amount: 9800,
    currency: "jpy",
    created: ago(5),
    customer: yuki.id,
    status: "failed",
    description: "Starter · annual upgrade",
    failure_code: "expired_card",
    failure_message: "Your card has expired.",
    billing_details: billing(yuki),
    card: cardDetails("jcb", "0505", "JP", { exp_month: 11, exp_year: 2026 }),
  });
  const chPending = charge(ctx, {
    id: "ch_3RkSepaPending01",
    amount: 2500,
    currency: "eur",
    created: ago(0, 1),
    status: "pending",
    description: "SEPA Direct Debit",
    billing_details: {
      address: null,
      email: "kasse@baeckerei-schulz.de",
      name: "Bäckerei Schulz",
      phone: null,
      tax_id: null,
    },
    payment_method_details: null,
  });
  const chWalkIn = charge(ctx, {
    id: "ch_3RkWalkInGuest01",
    amount: 1250,
    currency: "usd",
    created: ago(6),
    customer: noEmail.id,
    billing_details: { address: null, email: null, name: null, phone: null, tax_id: null },
    card: visa("5556", "GB"),
  });

  const allCharges = [
    chPending,
    chLena,
    chSarah,
    chMarcoFailed,
    chChfLarge,
    chYuki,
    chOliviaRefunded,
    chJonasPartial,
    chYukiFailed,
    chWalkIn,
    chAcmeDisputed,
  ];

  // ---------------------------------------------------------------- payment intents
  const piFromCharge = (c: Stripe.Charge): Stripe.PaymentIntent =>
    paymentIntent(ctx, {
      id: `pi_${c.id.slice(3)}`,
      amount: c.amount,
      currency: c.currency,
      created: c.created,
      customer: c.customer,
      description: c.description,
      latest_charge: c.id,
      payment_method: c.payment_method,
      receipt_email: c.billing_details.email,
      status:
        c.status === "succeeded" ? "succeeded" : c.status === "pending" ? "processing" : "requires_payment_method",
      last_payment_error:
        c.status === "failed"
          ? {
              type: "card_error",
              code: c.failure_code ?? undefined,
              message: c.failure_message ?? undefined,
              decline_code: "insufficient_funds",
            }
          : null,
    });
  const paymentIntents = [
    paymentIntent(ctx, {
      id: "pi_3RkRequiresAction",
      amount: 24900,
      currency: "chf",
      created: ago(0, 0.5),
      customer: lena.id,
      description: "Pro Plan · upgrade (3D Secure)",
      status: "requires_action",
      next_action: { type: "use_stripe_sdk", use_stripe_sdk: {} },
    }),
    ...allCharges.map(piFromCharge),
    paymentIntent(ctx, {
      id: "pi_3RkCanceledCart01",
      amount: 7400,
      currency: "eur",
      created: ago(7),
      description: "Abandoned checkout",
      status: "canceled",
      canceled_at: ago(6),
      cancellation_reason: "abandoned",
    }),
    paymentIntent(ctx, {
      id: "pi_3RkUncaptured001",
      amount: 59000,
      currency: "usd",
      created: ago(1),
      customer: sarah.id,
      description: "Hardware deposit (manual capture)",
      status: "requires_capture",
      capture_method: "manual",
      amount_capturable: 59000,
    }),
  ];

  // ---------------------------------------------------------------- subscriptions + invoices
  const subLena = subscription(ctx, {
    id: "sub_RkLenaProChf",
    customer: lena.id,
    price: proChf,
    created: ago(412),
    periodStart: ago(0, 2),
    periodEnd: inDays(31),
  });
  const subJonas = subscription(ctx, {
    id: "sub_RkJonasTeamEur",
    customer: jonas.id,
    price: teamEur,
    quantity: 2,
    created: ago(380),
    periodStart: ago(4),
    periodEnd: inDays(26),
    cancel_at_period_end: true,
    cancel_at: inDays(26),
    canceled_at: ago(1),
    cancellation_details: {
      comment: "Moving to an in-house tool",
      feedback: "switched_service",
      feedback_option: null,
      reason: "cancellation_requested",
    },
  });
  const subSarah = subscription(ctx, {
    id: "sub_RkSarahTrial",
    customer: sarah.id,
    price: proUsdYear,
    created: ago(9),
    periodStart: ago(9),
    periodEnd: inDays(5),
    status: "trialing",
    trial_start: ago(9),
    trial_end: inDays(5),
  });
  const subMarco = subscription(ctx, {
    id: "sub_RkMarcoPastDue",
    customer: marco.id,
    price: teamEur,
    created: ago(160),
    periodStart: ago(0, 9),
    periodEnd: inDays(30),
    status: "past_due",
  });
  const subOlivia = subscription(ctx, {
    id: "sub_RkOliviaCanceled",
    customer: olivia.id,
    price: proUsd,
    created: ago(530),
    periodStart: ago(33),
    periodEnd: ago(3),
    status: "canceled",
    canceled_at: ago(3),
    ended_at: ago(3),
    cancellation_details: {
      comment: null,
      feedback: "too_expensive",
      feedback_option: null,
      reason: "cancellation_requested",
    },
  });
  const subYuki = subscription(ctx, {
    id: "sub_RkYukiStarterJpy",
    customer: yuki.id,
    price: starterJpy,
    created: ago(201),
    periodStart: ago(2, 3),
    periodEnd: inDays(28),
  });

  const inLena = invoice(ctx, {
    id: "in_RkLena0003",
    customer: lena,
    currency: "chf",
    total: 4900,
    created: ago(0, 2),
    subscription: subLena.id,
    chargeId: chLena.id,
    paymentIntentId: `pi_${chLena.id.slice(3)}`,
  });
  const inJonas = invoice(ctx, {
    id: "in_RkJonas0003",
    customer: jonas,
    currency: "eur",
    total: 39800,
    created: ago(4),
    subscription: subJonas.id,
    chargeId: chJonasPartial.id,
    paymentIntentId: `pi_${chJonasPartial.id.slice(3)}`,
  });
  const inSarah = invoice(ctx, {
    id: "in_RkSarah0001",
    customer: sarah,
    currency: "usd",
    total: 0,
    created: ago(9),
    subscription: subSarah.id,
    billing_reason: "subscription_create",
  });
  const inMarco = invoice(ctx, {
    id: "in_RkMarco0006",
    customer: marco,
    currency: "eur",
    total: 19900,
    created: ago(0, 9),
    subscription: subMarco.id,
    paymentIntentId: `pi_${chMarcoFailed.id.slice(3)}`,
    status: "open",
    attempt_count: 2,
    next_payment_attempt: inDays(2),
    due_date: inDays(7),
  });
  const inOlivia = invoice(ctx, {
    id: "in_RkOlivia0017",
    customer: olivia,
    currency: "usd",
    total: 4900,
    created: ago(3),
    subscription: subOlivia.id,
    chargeId: chOliviaRefunded.id,
    paymentIntentId: `pi_${chOliviaRefunded.id.slice(3)}`,
  });
  const inYuki = invoice(ctx, {
    id: "in_RkYuki0007",
    customer: yuki,
    currency: "jpy",
    total: 980,
    created: ago(2, 3),
    subscription: subYuki.id,
    chargeId: chYuki.id,
    paymentIntentId: `pi_${chYuki.id.slice(3)}`,
  });
  const inAcme = invoice(ctx, {
    id: "in_RkAcme0002",
    customer: acme,
    currency: "usd",
    total: 89900,
    created: ago(18),
    chargeId: chAcmeDisputed.id,
    paymentIntentId: `pi_${chAcmeDisputed.id.slice(3)}`,
    description: "Enterprise add-on",
  });
  const inDraft = invoice(ctx, {
    id: "in_RkAcmeDraft03",
    customer: acme,
    currency: "usd",
    total: 120000,
    created: ago(0, 3),
    status: "draft",
    description: "Q1 2027 consulting",
  });

  subLena.latest_invoice = inLena.id;
  subJonas.latest_invoice = inJonas.id;
  subSarah.latest_invoice = inSarah.id;
  subMarco.latest_invoice = inMarco.id;
  subOlivia.latest_invoice = inOlivia.id;
  subYuki.latest_invoice = inYuki.id;

  const subscriptions = [subLena, subJonas, subSarah, subMarco, subOlivia, subYuki];
  const subsFor = (c: Stripe.Customer) => subscriptions.filter((s) => s.customer === c.id && s.status !== "canceled");
  const customers = [sarah, lena, jonas, yuki, marco, acme, olivia, noEmail].sort((a, b) => b.created - a.created);
  for (const c of customers) {
    const data = subsFor(c);
    c.subscriptions = { object: "list", data, has_more: false, url: `/v1/customers/${c.id}/subscriptions` };
  }

  // ---------------------------------------------------------------- refunds, disputes
  const refunds = [
    refund({
      id: "re_3RkOliviaFull001",
      charge: chOliviaRefunded.id,
      amount: 4900,
      currency: "usd",
      created: ago(2),
      customer: olivia.id,
    }),
    refund({
      id: "re_3RkJonasSeat0001",
      charge: chJonasPartial.id,
      amount: 19900,
      currency: "eur",
      created: ago(3),
      customer: jonas.id,
      reason: null,
    }),
  ];
  chOliviaRefunded.refunds = {
    object: "list",
    data: [refunds[0]],
    has_more: false,
    url: `/v1/charges/${chOliviaRefunded.id}/refunds`,
  };
  chJonasPartial.refunds = {
    object: "list",
    data: [refunds[1]],
    has_more: false,
    url: `/v1/charges/${chJonasPartial.id}/refunds`,
  };

  const disputes = [
    dispute(ctx, {
      id: "dp_RkAcmeFraud001",
      charge: chAcmeDisputed.id,
      amount: 89900,
      currency: "usd",
      created: ago(2),
      dueBy: inDays(4),
      reason: "fraudulent",
      status: "needs_response",
    }),
    dispute(ctx, {
      id: "dp_RkChfProduct02",
      charge: chChfLarge.id,
      amount: 125000,
      currency: "chf",
      created: ago(1),
      dueBy: inDays(1.5),
      reason: "product_not_received",
      status: "warning_needs_response",
    }),
    dispute(ctx, {
      id: "dp_RkEurReview003",
      charge: "ch_3RkOldEurCharge9",
      amount: 14900,
      currency: "eur",
      created: ago(20),
      dueBy: ago(6),
      reason: "subscription_canceled",
      status: "under_review",
    }),
    dispute(ctx, {
      id: "dp_RkUsdWon000004",
      charge: "ch_3RkOldUsdCharge8",
      amount: 4900,
      currency: "usd",
      created: ago(60),
      dueBy: ago(45),
      reason: "duplicate",
      status: "won",
    }),
  ];

  // ---------------------------------------------------------------- balance, transactions, payouts
  const balance: Stripe.Balance = {
    object: "balance",
    livemode: ctx.livemode,
    available: [
      { amount: 1284550, currency: "chf", source_types: { card: 1284550 } },
      { amount: 4567820, currency: "usd", source_types: { card: 4567820 } },
      { amount: 890140, currency: "eur", source_types: { card: 865140, bank_account: 25000 } },
      { amount: 1250000, currency: "jpy", source_types: { card: 1250000 } },
    ],
    pending: [
      { amount: 129900, currency: "chf", source_types: { card: 129900 } },
      { amount: 150000, currency: "usd", source_types: { card: 150000 } },
      { amount: -12000, currency: "eur", source_types: { card: -12000 } },
      { amount: 980, currency: "jpy", source_types: { card: 980 } },
    ],
    instant_available: [{ amount: 1284550, currency: "chf", source_types: { card: 1284550 }, net_available: [] }],
  };

  const fee = (amount: number) => Math.round(amount * 0.029 + 30);
  const balanceTransactions: Stripe.BalanceTransaction[] = [
    balanceTransaction({
      id: "txn_3RkLenaPro0001",
      type: "charge",
      amount: 4900,
      fee: fee(4900),
      currency: "chf",
      created: chLena.created,
      source: chLena.id,
      description: chLena.description,
    }),
    balanceTransaction({
      id: "txn_3RkSarahWorkshop",
      type: "charge",
      amount: 150000,
      fee: fee(150000),
      currency: "usd",
      created: chSarah.created,
      source: chSarah.id,
      description: chSarah.description,
    }),
    balanceTransaction({
      id: "txn_3RkLenaAnnual02",
      type: "charge",
      amount: 125000,
      fee: fee(125000),
      currency: "chf",
      created: chChfLarge.created,
      source: chChfLarge.id,
      description: chChfLarge.description,
    }),
    balanceTransaction({
      id: "txn_3RkYukiStarter01",
      type: "charge",
      amount: 980,
      fee: 59,
      currency: "jpy",
      created: chYuki.created,
      source: chYuki.id,
      description: chYuki.description,
    }),
    balanceTransaction({
      id: "txn_RkOliviaFull001",
      type: "refund",
      amount: -4900,
      currency: "usd",
      created: ago(2),
      source: refunds[0].id,
      description: "REFUND FOR CHARGE (Pro Plan · Nov 2026)",
    }),
    balanceTransaction({
      id: "txn_RkPayoutChf0001",
      type: "payout",
      amount: -980000,
      currency: "chf",
      created: ago(2),
      source: "po_RkChfPaid000001",
      description: "STRIPE PAYOUT",
      // A payout debits the balance at once.
      available_on: ago(2),
      status: "available",
    }),
    balanceTransaction({
      id: "txn_RkAcmeDispute01",
      type: "adjustment",
      amount: -89900,
      fee: 1500,
      currency: "usd",
      created: ago(2),
      source: disputes[0].id,
      description: "Chargeback withdrawal for ch_3RkAcmeDisputed1",
      reporting_category: "dispute",
    }),
    balanceTransaction({
      id: "txn_3RkJonasPartial1",
      type: "charge",
      amount: 39800,
      fee: fee(39800),
      currency: "eur",
      created: chJonasPartial.created,
      source: chJonasPartial.id,
      description: chJonasPartial.description,
    }),
    balanceTransaction({
      id: "txn_RkJonasSeat0001",
      type: "refund",
      amount: -19900,
      currency: "eur",
      created: ago(3),
      source: refunds[1].id,
      description: "REFUND FOR CHARGE (Team Plan · 2 seats)",
    }),
    balanceTransaction({
      id: "txn_RkStripeFee0001",
      type: "stripe_fee",
      amount: -2000,
      currency: "usd",
      created: ago(5),
      description: "Radar for Fraud Teams (Nov 2026)",
      reporting_category: "fee",
    }),
    // Incoming (pending) funds with their availability dates, for the Balance widget's expected payout (4 Jan 2027).
    balanceTransaction({
      id: "txn_3RkIncomingChf01",
      type: "charge",
      amount: 89000,
      fee: fee(89000),
      currency: "chf",
      created: ago(1),
      available_on: inDays(5),
      status: "pending",
      description: "Team Plan · annual",
    }),
    balanceTransaction({
      id: "txn_RkIncomingRefund",
      type: "refund",
      amount: -15000,
      currency: "chf",
      created: ago(0, 3),
      available_on: inDays(7),
      status: "pending",
      description: "REFUND FOR CHARGE (Pro Plan)",
    }),
    balanceTransaction({
      id: "txn_3RkIncomingEur01",
      type: "charge",
      amount: 45000,
      fee: fee(45000),
      currency: "eur",
      created: ago(0, 5),
      available_on: inDays(33),
      status: "pending",
      description: "Workshop deposit (available after the payout)",
    }),
    balanceTransaction({
      id: "txn_3RkIncomingUsd01",
      type: "charge",
      amount: 32000,
      fee: fee(32000),
      currency: "usd",
      created: ago(1),
      available_on: inDays(3),
      status: "pending",
      description: "Workshop seat",
    }),
  ];

  const payouts = [
    payout(ctx, {
      id: "po_RkUsdInTransit01",
      amount: 2500000,
      currency: "usd",
      created: ago(0, 7),
      arrival_date: inDays(1),
      status: "in_transit",
    }),
    payout(ctx, {
      id: "po_RkChfPending001",
      amount: 450000,
      currency: "chf",
      created: ago(0, 1),
      arrival_date: inDays(2),
      status: "pending",
    }),
    payout(ctx, {
      id: "po_RkEurFailed0001",
      amount: 320000,
      currency: "eur",
      created: ago(3),
      arrival_date: ago(1),
      status: "failed",
      failure_code: "account_closed",
      failure_message: "The bank account has been closed.",
      failure_balance_transaction: "txn_RkEurFailRev001",
      reconciliation_status: "not_applicable",
    }),
    payout(ctx, {
      id: "po_RkChfPaid000001",
      amount: 980000,
      currency: "chf",
      created: ago(4),
      arrival_date: ago(2),
      status: "paid",
    }),
    payout(ctx, {
      id: "po_RkJpyPaid000001",
      amount: 850000,
      currency: "jpy",
      created: ago(8),
      arrival_date: ago(6),
      status: "paid",
    }),
  ];

  // ---------------------------------------------------------------- coupons, payment links, connected accounts
  const coupons = [
    coupon(ctx, {
      id: "WINTER25",
      created: ago(12),
      name: "Winter Sale 25%",
      percent_off: 25,
      duration: "once",
      redeem_by: inDays(21),
      times_redeemed: 37,
      max_redemptions: 200,
    }),
    coupon(ctx, {
      id: "CHF10OFF",
      created: ago(60),
      name: "CHF 10 off",
      amount_off: 1000,
      currency: "chf",
      duration: "repeating",
      duration_in_months: 3,
      times_redeemed: 12,
    }),
    coupon(ctx, {
      id: "LAUNCH50",
      created: ago(300),
      name: "Launch 50%",
      percent_off: 50,
      duration: "forever",
      valid: false,
      times_redeemed: 100,
      max_redemptions: 100,
    }),
  ];
  const paymentLinks = [
    paymentLink(ctx, { id: "plink_RkWorkshopUsd", currency: "usd", metadata: { product: workshop.id } }),
    paymentLink(ctx, { id: "plink_RkProChfMonth", currency: "chf", metadata: { product: pro.id } }),
  ];
  const accounts = [
    account({
      id: "acct_1RkStudioNord",
      type: "express",
      email: "finance@studio-nord.de",
      country: "DE",
      default_currency: "eur",
      business_profile: {
        name: "Studio Nord GmbH",
        mcc: null,
        url: "https://studio-nord.de",
        support_email: null,
        support_phone: null,
        support_url: null,
        product_description: null,
        annual_revenue: null,
        estimated_worker_count: null,
        minority_owned_business_designation: null,
        monthly_estimated_revenue: undefined,
        specified_commercial_transactions_act_url: null,
        support_address: null,
      },
      created: ago(220),
    }),
    account({
      id: "acct_1RkKyotoCrafts",
      type: "standard",
      email: "hello@kyoto-crafts.jp",
      country: "JP",
      default_currency: "jpy",
      charges_enabled: true,
      payouts_enabled: false,
      created: ago(40),
    }),
    account({
      id: "acct_1RkPixelAndCo",
      type: "custom",
      email: null,
      country: "US",
      default_currency: "usd",
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: false,
      created: ago(2),
    }),
  ];

  // ---------------------------------------------------------------- events
  const checkoutSession = {
    id: "cs_live_RkPreview01",
    object: "checkout.session",
    amount_total: 39800,
    currency: "eur",
    customer: jonas.id,
  };
  let n = 0;
  const ev = (
    type: Stripe.Event.Type,
    created: number,
    object: { id?: string; object: string } & object,
    previous?: object,
  ) =>
    event(ctx, { id: `evt_1Rk${String(++n).padStart(4, "0")}Preview${type.length}`, type, created, object, previous });
  const events = [
    ev("payment_intent.requires_action", ago(0, 0.5), paymentIntents[0]),
    ev("charge.pending", chPending.created, chPending),
    ev("charge.succeeded", chLena.created, chLena),
    ev("invoice.paid", inLena.created + 60, inLena),
    ev("customer.subscription.updated", ago(0, 2), subLena, { items: { data: [] } }),
    ev("charge.succeeded", chSarah.created, chSarah),
    ev("payout.created", payouts[0].created, payouts[0]),
    ev("charge.failed", chMarcoFailed.created, chMarcoFailed),
    ev("invoice.payment_failed", inMarco.created, inMarco),
    ev("customer.subscription.updated", ago(0, 9), subMarco, { status: "active" }),
    ev("charge.dispute.created", disputes[1].created, disputes[1]),
    ev("customer.subscription.updated", ago(1), subJonas, { cancel_at_period_end: false }),
    ev("charge.dispute.created", disputes[0].created, disputes[0]),
    ev("charge.refunded", refunds[0].created, chOliviaRefunded),
    ev("payout.failed", payouts[2].arrival_date, payouts[2]),
    ev("customer.subscription.deleted", subOlivia.ended_at ?? ago(3), subOlivia),
    ev("customer.created", noEmail.created, noEmail),
    ev("checkout.session.completed", ago(4), checkoutSession),
    ev("customer.subscription.trial_will_end", ago(0, 4), subSarah),
  ].sort((a, b) => b.created - a.created);

  const store: FixtureStore = {
    balance,
    charges: allCharges.sort((a, b) => b.created - a.created),
    payment_intents: paymentIntents.sort((a, b) => b.created - a.created),
    customers,
    subscriptions,
    invoices: [inDraft, inLena, inMarco, inYuki, inOlivia, inJonas, inSarah, inAcme],
    products: [pro, team, starter, workshop, archived],
    prices: [proChf, proUsd, proUsdYear, teamEur, starterJpy, workshopUsd],
    balance_transactions: balanceTransactions.sort((a, b) => b.created - a.created),
    payouts,
    disputes,
    refunds,
    coupons,
    payment_links: paymentLinks,
    accounts,
    events,
  };

  if (environment === "test") {
    // Test mode: a sandbox with less going on, so Test and Live screenshots are distinguishable at a glance.
    store.charges = store.charges.filter((c) => c.currency !== "jpy");
    store.events = store.events.slice(0, 12);
    store.balance.available = store.balance.available.map((b) => ({ ...b, amount: Math.round(b.amount / 10) }));
    store.balance.pending = store.balance.pending.map((b) => ({ ...b, amount: Math.round(b.amount / 10) }));
    // No payout created yet (none pending or in transit), so the Balance widget shows the expected payout instead.
    store.payouts = store.payouts.filter((p) => p.status !== "pending" && p.status !== "in_transit");
  }
  return store;
};

export { NOW };
