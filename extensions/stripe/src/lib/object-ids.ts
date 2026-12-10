/**
 * Recognises what a user pasted into a search bar: a Stripe object id, a Stripe Dashboard URL, an email, or plain
 * text. No Raycast imports: unit tested in object-ids.test.ts.
 */

export type StripeObjectType =
  | "charge"
  | "payment_intent"
  | "customer"
  | "invoice"
  | "subscription"
  | "subscription_item"
  | "event"
  | "payout"
  | "refund"
  | "dispute"
  | "account"
  | "price"
  | "product"
  | "payment_method"
  | "checkout_session"
  | "payment_link"
  | "balance_transaction";

export type StripeObjectInfo = {
  type: StripeObjectType;
  /** Title Case name, e.g. "Payment Intent". */
  label: string;
  /**
   * Dashboard path below the environment's base URL, e.g. "payments/pi_123", or null when the Dashboard has no
   * page addressed by this id (the object's page is reached through a related object instead).
   */
  dashboardPath: string | null;
  /** SDK resource that retrieves the object, e.g. "paymentIntents" for `stripe.paymentIntents.retrieve(id)`. */
  resource: string;
};

type PrefixInfo = Omit<StripeObjectInfo, "dashboardPath"> & { path: string | null };

/** Id prefixes (without the trailing "_") and what they identify. Longer prefixes are tried first. */
const PREFIXES: Record<string, PrefixInfo> = {
  ch: { type: "charge", label: "Charge", path: "payments", resource: "charges" },
  py: { type: "charge", label: "Payment", path: "payments", resource: "charges" },
  pi: { type: "payment_intent", label: "Payment Intent", path: "payments", resource: "paymentIntents" },
  cus: { type: "customer", label: "Customer", path: "customers", resource: "customers" },
  in: { type: "invoice", label: "Invoice", path: "invoices", resource: "invoices" },
  sub: { type: "subscription", label: "Subscription", path: "subscriptions", resource: "subscriptions" },
  si: { type: "subscription_item", label: "Subscription Item", path: null, resource: "subscriptionItems" },
  evt: { type: "event", label: "Event", path: "events", resource: "events" },
  po: { type: "payout", label: "Payout", path: "payouts", resource: "payouts" },
  re: { type: "refund", label: "Refund", path: null, resource: "refunds" },
  dp: { type: "dispute", label: "Dispute", path: "disputes", resource: "disputes" },
  du: { type: "dispute", label: "Dispute", path: "disputes", resource: "disputes" },
  acct: { type: "account", label: "Connected Account", path: "connect/accounts", resource: "accounts" },
  price: { type: "price", label: "Price", path: "prices", resource: "prices" },
  prod: { type: "product", label: "Product", path: "products", resource: "products" },
  pm: { type: "payment_method", label: "Payment Method", path: null, resource: "paymentMethods" },
  cs: { type: "checkout_session", label: "Checkout Session", path: null, resource: "checkout.sessions" },
  plink: { type: "payment_link", label: "Payment Link", path: "payment-links", resource: "paymentLinks" },
  txn: { type: "balance_transaction", label: "Balance Transaction", path: null, resource: "balanceTransactions" },
};

const ID_PATTERN = /^([a-z]+)_([A-Za-z0-9][A-Za-z0-9_]*)$/;

/** API keys (secret, restricted, publishable) and webhook secrets. Input like this is never sent anywhere. */
const SECRET_PATTERN = /\b(?:(?:sk|rk|pk)_(?:test|live)|whsec)_\S+/;

/** Info about a Stripe id, or null when the prefix is unknown or the text is not shaped like an id. */
export const classifyStripeId = (id: string): StripeObjectInfo | null => {
  const match = ID_PATTERN.exec(id);
  if (!match || match[2].length < 3) return null;
  // Subscription schedules ("sub_sched_...") share the "sub" prefix but are not subscriptions.
  if (id.startsWith("sub_sched_")) return null;
  const info = PREFIXES[match[1]];
  if (!info) return null;
  const { path, ...rest } = info;
  return { ...rest, dashboardPath: path ? `${path}/${id}` : null };
};

/** "test" or "live" when an id carries its mode, e.g. Checkout Session ids ("cs_test_..."). */
const envFromId = (id: string): "test" | "live" | undefined => {
  const match = /^[a-z]+_(test|live)_/.exec(id);
  return match ? (match[1] as "test" | "live") : undefined;
};

const EMAIL_PATTERN = /^[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+$/;

/** True for something shaped like an email address. */
export const isEmail = (value: string): boolean => EMAIL_PATTERN.test(value);

export type ParsedSearchInput =
  | { kind: "empty" }
  /** Looks like an API key or webhook secret: never send it to Stripe or keep it in a cache key. */
  | { kind: "secret" }
  | {
      kind: "id";
      id: string;
      object: StripeObjectInfo;
      /** Where the id came from: typed or pasted on its own, or taken from a Dashboard URL. */
      source: "id" | "url";
      /** Mode the URL (or id) points at, when it says: "/test/" in a Dashboard URL, or "cs_test_" ids. */
      environment?: "test" | "live";
    }
  | { kind: "email"; email: string }
  | { kind: "text"; text: string };

/** Strips whitespace, wrapping quotes, backticks and angle brackets, and a "mailto:" prefix. */
export const cleanSearchInput = (input: string): string => {
  let value = input.trim();
  for (;;) {
    const unwrapped = value.replace(/^(["'`<])(.*)(["'`>])$/s, (whole, open: string, inner: string, close: string) =>
      (open === "<" ? close === ">" : open === close) ? inner.trim() : whole,
    );
    if (unwrapped === value) break;
    value = unwrapped;
  }
  return value.replace(/^mailto:/i, "").trim();
};

const parseDashboardUrl = (value: string): ParsedSearchInput | null => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.hostname !== "dashboard.stripe.com") return null;
  const segments = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  // The object is the last id in the path: "/acct_1/test/payments/pi_2" is the payment intent, not the account.
  for (let i = segments.length - 1; i >= 0; i--) {
    const object = classifyStripeId(segments[i]);
    if (!object) continue;
    const environment = segments.includes("test") ? "test" : (envFromId(segments[i]) ?? "live");
    return { kind: "id", id: segments[i], object, source: "url", environment };
  }
  return null;
};

/**
 * Classifies search bar input. Accepts ids ("pi_123"), Dashboard URLs ("https://dashboard.stripe.com/test/payments/pi_123",
 * whose "/test/" says the object is in Test mode), emails (also "mailto:" links) and falls back to plain text.
 */
export const parseSearchInput = (input: string): ParsedSearchInput => {
  const value = cleanSearchInput(input);
  if (!value) return { kind: "empty" };
  if (SECRET_PATTERN.test(value)) return { kind: "secret" };

  if (/^https?:\/\//i.test(value)) {
    const fromUrl = parseDashboardUrl(value);
    if (fromUrl) return fromUrl;
    return { kind: "text", text: value };
  }

  const object = classifyStripeId(value);
  if (object) {
    const environment = envFromId(value);
    return { kind: "id", id: value, object, source: "id", ...(environment ? { environment } : {}) };
  }
  if (isEmail(value)) return { kind: "email", email: value };
  return { kind: "text", text: value };
};
