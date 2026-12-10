import type Stripe from "stripe";
import { formatAmount, formatAmountPlain, parseMajorAmount } from "@src/lib/money";
import { CATEGORY_PREFIXES, getEventCategory, type EventCategory } from "@src/lib/mappers/events";
import { isRecord } from "@src/lib/mappers/shared";
import { classifyStripeId, cleanSearchInput, parseSearchInput, type StripeObjectInfo } from "@src/lib/object-ids";
import { formatRecurringTotal, getRecurringTotal } from "@src/lib/subscriptions";

/**
 * Builders for Stripe's Search API (https://docs.stripe.com/search#search-query-language) and the client-side
 * filters the read views fall back to. No Raycast imports: unit tested in search.test.ts.
 *
 * Search query language, as used here:
 * - a clause is `field:"value"` (exact) or `field~"value"` (substring, at least 3 characters, only on some
 *   fields); numbers are unquoted (`amount:1250`); metadata is `metadata["key"]:"value"`;
 * - clauses are joined by `AND` or by `OR`, never both in one query, and there are no parentheses.
 *
 * Searchable fields (https://docs.stripe.com/search#query-fields):
 * - charges: amount, billing_details.address.postal_code, created, currency, customer, disputed, metadata,
 *   payment_method_details.card.last4, refunded, status. `billing_details.email` is not searchable, so an email
 *   is first resolved to customers.
 * - payment intents: amount, created, currency, customer, metadata, status.
 * - customers: created, email (also `~`), metadata, name (also `~`), phone.
 *
 * Search is eventually consistent (usually under a minute behind) and not available to accounts in India, so
 * every view keeps a client-side filter to fall back on.
 */

// ------------------------------------------------------------------ query language

/** Escapes a value for use inside double quotes: backslashes and double quotes get a backslash. */
export const escapeSearchValue = (value: string): string => value.replace(/["\\]/g, "\\$&");

/** `field:"value"` (exact match) or `field~"value"` (substring match). */
export const searchClause = (field: string, value: string, operator: ":" | "~" = ":"): string =>
  `${field}${operator}"${escapeSearchValue(value)}"`;

/** `field:1250` for numeric fields such as `amount`. */
export const numericClause = (field: string, value: number): string => `${field}:${Math.trunc(value)}`;

/** `metadata["key"]:"value"`. */
export const metadataClause = (key: string, value: string): string =>
  `metadata["${escapeSearchValue(key)}"]:"${escapeSearchValue(value)}"`;

/**
 * A query as groups of alternatives: the groups are ANDed, the alternatives in one group are ORed. Stripe cannot
 * combine AND and OR, so groups that would need both are dropped (and must be applied client-side), the first
 * group winning. `complete` is false when anything was dropped.
 */
export const combineQuery = (groups: string[][]): { query: string | null; complete: boolean } => {
  const nonEmpty = groups.filter((group) => group.length > 0);
  if (nonEmpty.length === 0) return { query: null, complete: true };
  const [first, ...rest] = nonEmpty;
  if (first.length > 1) return { query: first.join(" OR "), complete: rest.length === 0 };
  const kept = [first, ...rest.filter((group) => group.length === 1)];
  return { query: kept.map((group) => group[0]).join(" AND "), complete: kept.length === nonEmpty.length };
};

/** Fields Stripe's Search API accepts, per object type the read views search. */
export const SEARCH_QUERY_FIELDS: Partial<Record<StripeObjectInfo["type"], readonly string[]>> = {
  charge: [
    "amount",
    "billing_details.address.postal_code",
    "created",
    "currency",
    "customer",
    "disputed",
    "metadata",
    "payment_method_details.card.last4",
    "refunded",
    "status",
  ],
  payment_intent: ["amount", "created", "currency", "customer", "metadata", "status"],
  customer: ["created", "email", "metadata", "name", "phone"],
};

/** One clause: optional "-", a field (metadata with a key), an operator and a value that starts right after it. */
const RAW_CLAUSE = /^-?([a-z_][a-z0-9_.]*)(\[["'][^"']+["']\])?(:|~|>=|<=|>|<)(\S)/i;

/**
 * True when the user typed search query syntax themselves, e.g. `status:"failed"` or `metadata["order"]:"6735"`:
 * every clause (joined by AND or OR) names one of `fields` and its value follows the operator without a space.
 * Prose such as "Order: 123" or "re: refund" stays text.
 */
export const isRawSearchQuery = (text: string, fields: readonly string[]): boolean => {
  const clauses = text.trim().split(/\s+(?:AND|OR)\s+/);
  return clauses.every((clause) => {
    const match = RAW_CLAUSE.exec(clause);
    if (!match) return false;
    const [, field, key] = match;
    if (key && field !== "metadata") return false;
    return fields.includes(field);
  });
};

/** The Search API fields of the view's object types. */
const searchFieldsFor = (objectTypes: StripeObjectInfo["type"][]): string[] =>
  objectTypes.flatMap((type) => SEARCH_QUERY_FIELDS[type] ?? []);

/** Query for 4 digits on charges: card last 4 or billing postal code (ORed, so no other clause can be ANDed). */
export const last4OrPostalCodeQuery = (digits: string): string =>
  `${searchClause("payment_method_details.card.last4", digits)} OR ${searchClause("billing_details.address.postal_code", digits)}`;

/** Customers with exactly this email (case as Stripe stores it). */
export const customerEmailQuery = (email: string): string => searchClause("email", email);

/** Minimum length Stripe accepts for substring (`~`) search. */
export const MIN_SUBSTRING_LENGTH = 3;

/**
 * Customers whose name or email contains `text`, or null when the text is too short for substring search.
 */
export const customerTextQuery = (text: string): string | null => {
  const clean = cleanSearchInput(text);
  if (clean.length < MIN_SUBSTRING_LENGTH) return null;
  return `${searchClause("name", clean, "~")} OR ${searchClause("email", clean, "~")}`;
};

// ------------------------------------------------------------------ free-text heuristics

const CURRENCY_CODES: Set<string> | null = (() => {
  try {
    const supported = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("currency");
    return supported ? new Set(supported.map((code) => code.toLowerCase())) : null;
  } catch {
    return null;
  }
})();

const isCurrencyCode = (code: string) => /^[a-z]{3}$/.test(code) && (CURRENCY_CODES?.has(code) ?? true);

/**
 * An amount with an explicit currency code, e.g. "12.50 usd", "EUR 1,200", "1000 jpy", as a minor-unit integer.
 * Null without a currency code: "12.50" alone means 1250 in USD but 12500 in KWD, so it is ambiguous.
 */
export const parseAmountQuery = (text: string): { amount: number; currency: string } | null => {
  const match = /^(?:([a-z]{3})\s*([\d.,]+)|([\d.,]+)\s*([a-z]{3}))$/i.exec(text.trim());
  if (!match) return null;
  const currency = (match[1] ?? match[4]).toLowerCase();
  if (!isCurrencyCode(currency)) return null;
  const parsed = parseMajorAmount(match[2] ?? match[3], currency);
  return parsed.ok ? { amount: parsed.amount, currency } : null;
};

/** What a list view does with its search bar text and filter. */
export type SearchPlan =
  /** The list endpoint, filtered client-side by `localText` (may be empty). */
  | { kind: "list"; localText: string }
  /**
   * The search endpoint; results are further filtered client-side by `localText` (may be empty).
   * `raw`: the user typed the query, so it means nothing to the client-side filter; without Search there is
   * nothing to fall back on. `listIfEmpty`: when the first search returns nothing (Search lags behind by up to a
   * minute), filter the listed items by `text` instead.
   */
  | { kind: "search"; query: string; localText: string; text: string; raw?: true; listIfEmpty?: true }
  /** Resolve the email to customers first, then search with `customer` alternatives ANDed with `groups`. */
  | { kind: "customer_email"; email: string; groups: string[][]; text: string }
  /** Retrieve one object by id. */
  | { kind: "retrieve"; id: string; text: string }
  /** The input looks like an API key: do nothing with it. */
  | { kind: "secret" };

export type SearchPlanOptions = {
  /** Object types this view lists; ids of these types are retrieved directly. */
  objectTypes: StripeObjectInfo["type"][];
  /** Status filter as alternatives (ORed). Empty for "All". */
  statusClauses: string[];
  /** Whether 4 digits mean a card's last 4 (charges). */
  supportsLast4: boolean;
};

/**
 * Turns search bar text plus a status filter into a plan. Supported input: an id of the listed type (retrieved),
 * a customer id, an email (resolved to customers), "4242" (card last 4 or postal code, charges only), an amount with
 * a currency ("12.50 usd"), or raw query syntax on the view's searchable fields (`status:"failed"`). Other text
 * filters the loaded items client-side.
 */
export const planSearch = (input: string, options: SearchPlanOptions): SearchPlan => {
  const parsed = parseSearchInput(input);
  const status = options.statusClauses;
  const search = (groups: string[][], text: string, localText = ""): SearchPlan => {
    const { query } = combineQuery(groups);
    return query ? { kind: "search", query, localText, text } : { kind: "list", localText: text };
  };

  switch (parsed.kind) {
    case "secret":
      return { kind: "secret" };
    case "empty":
      return search([status], "");
    case "id":
      if (options.objectTypes.includes(parsed.object.type)) return { kind: "retrieve", id: parsed.id, text: parsed.id };
      if (parsed.object.type === "customer") return search([[searchClause("customer", parsed.id)], status], parsed.id);
      return search([status], parsed.id, parsed.id);
    case "email":
      return { kind: "customer_email", email: parsed.email, groups: [status], text: parsed.email };
    case "text": {
      const text = parsed.text;
      if (isRawSearchQuery(text, searchFieldsFor(options.objectTypes))) {
        const plan = search([text.includes(" OR ") ? text.split(" OR ") : [text], status], text);
        return plan.kind === "search" ? { ...plan, raw: true } : plan;
      }
      if (options.supportsLast4 && /^\d{4}$/.test(text)) {
        // Stripe cannot mix AND and OR: with a status filter, search the card's last 4 only.
        const query =
          status.length === 0
            ? last4OrPostalCodeQuery(text)
            : combineQuery([[searchClause("payment_method_details.card.last4", text)], status]).query;
        return query ? { kind: "search", query, localText: "", text, listIfEmpty: true } : search([status], text, text);
      }
      const amount = parseAmountQuery(text);
      if (amount) {
        return search(
          [[numericClause("amount", amount.amount)], [searchClause("currency", amount.currency)], status],
          text,
        );
      }
      return search([status], text, text);
    }
  }
};

/**
 * Whether a failed search should fall back to listing: only errors about the search itself (a query Stripe rejects,
 * 400, or Search not being available for the account). Authentication, permission, rate limit, server and network
 * errors are not hidden behind a fallback: they are shown as they are.
 */
export const isSearchFallbackError = (error: unknown): boolean => {
  if (!isRecord(error)) return false;
  const statusCode = typeof error.statusCode === "number" ? error.statusCode : undefined;
  if (statusCode === 400) return true;
  const message = typeof error.message === "string" ? error.message : "";
  return statusCode === 404 && error.code !== "resource_missing" && /search/i.test(message);
};

/** The query for a `customer_email` plan once its customers are known, or null when there are none. */
export const buildCustomerScopedQuery = (customerIds: string[], groups: string[][]): string | null => {
  if (customerIds.length === 0) return null;
  return combineQuery([customerIds.map((id) => searchClause("customer", id)), ...groups]).query;
};

/** True when every whitespace-separated token of `text` occurs in one of `fields` (case-insensitive). */
export const matchesText = (fields: Array<string | number | null | undefined>, text: string): boolean => {
  const tokens = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = fields
    .filter((field) => field !== null && field !== undefined && field !== "")
    .join(" ")
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
};

const idOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : isRecord(value) && typeof value.id === "string" ? value.id : undefined;

const metadataValues = (metadata: unknown): string[] =>
  isRecord(metadata) ? Object.entries(metadata).flatMap(([key, value]) => [key, String(value)]) : [];

// ------------------------------------------------------------------ charges

export type ChargeStatusFilter = "all" | "succeeded" | "failed" | "pending" | "refunded" | "disputed";

type StatusFilterDef<T> = { value: string; title: string; clauses: string[]; matches: (item: T) => boolean };

type ChargeFilterSource = Pick<Stripe.Charge, "status" | "refunded" | "disputed">;

export const CHARGE_STATUS_FILTERS: StatusFilterDef<ChargeFilterSource>[] = [
  { value: "all", title: "All Charges", clauses: [], matches: () => true },
  {
    value: "succeeded",
    title: "Succeeded",
    clauses: [searchClause("status", "succeeded")],
    matches: (c) => c.status === "succeeded",
  },
  {
    value: "failed",
    title: "Failed",
    clauses: [searchClause("status", "failed")],
    matches: (c) => c.status === "failed",
  },
  {
    value: "pending",
    title: "Pending",
    clauses: [searchClause("status", "pending")],
    matches: (c) => c.status === "pending",
  },
  {
    value: "refunded",
    title: "Fully Refunded",
    clauses: [searchClause("refunded", "true")],
    matches: (c) => c.refunded,
  },
  { value: "disputed", title: "Disputed", clauses: [searchClause("disputed", "true")], matches: (c) => c.disputed },
];

/** Text the Charges view filters on client-side: ids, customer, billing details, card, amount, metadata. */
export const chargeSearchFields = (
  charge: Pick<
    Stripe.Charge,
    | "id"
    | "amount"
    | "currency"
    | "status"
    | "description"
    | "customer"
    | "payment_intent"
    | "billing_details"
    | "metadata"
  > & { payment_method_details: { card?: { last4?: string | null; brand?: string | null } | null } | null },
): Array<string | null | undefined> => [
  charge.id,
  idOf(charge.payment_intent),
  idOf(charge.customer),
  charge.description,
  charge.status,
  charge.billing_details?.email,
  charge.billing_details?.name,
  charge.billing_details?.address?.postal_code,
  charge.payment_method_details?.card?.last4,
  charge.payment_method_details?.card?.brand,
  charge.currency,
  formatAmountPlain(charge.amount, charge.currency),
  formatAmount(charge.amount, charge.currency, { locale: "en-US" }),
  ...metadataValues(charge.metadata),
];

// ------------------------------------------------------------------ payment intents

type PaymentIntentFilterSource = Pick<Stripe.PaymentIntent, "status">;

const statusFilter = (
  value: string,
  title: string,
  statuses: Stripe.PaymentIntent.Status[],
): StatusFilterDef<PaymentIntentFilterSource> => ({
  value,
  title,
  clauses: statuses.map((status) => searchClause("status", status)),
  matches: (pi) => statuses.includes(pi.status),
});

export const PAYMENT_INTENT_STATUS_FILTERS: StatusFilterDef<PaymentIntentFilterSource>[] = [
  { value: "all", title: "All Payment Intents", clauses: [], matches: () => true },
  statusFilter("incomplete", "Incomplete", ["requires_payment_method", "requires_confirmation", "requires_action"]),
  statusFilter("requires_capture", "Ready to Capture", ["requires_capture"]),
  statusFilter("processing", "Processing", ["processing"]),
  statusFilter("succeeded", "Succeeded", ["succeeded"]),
  statusFilter("canceled", "Canceled", ["canceled"]),
];

export const paymentIntentSearchFields = (
  pi: Pick<
    Stripe.PaymentIntent,
    "id" | "amount" | "currency" | "status" | "description" | "customer" | "receipt_email" | "metadata"
  > & { latest_charge?: string | Stripe.Charge | null },
): Array<string | null | undefined> => [
  pi.id,
  idOf(pi.customer),
  idOf(pi.latest_charge),
  pi.description,
  pi.status,
  pi.receipt_email,
  pi.currency,
  formatAmountPlain(pi.amount, pi.currency),
  formatAmount(pi.amount, pi.currency, { locale: "en-US" }),
  ...metadataValues(pi.metadata),
];

/** The filter definition for `value`, or the first ("All") one. */
export const findStatusFilter = <T>(filters: StatusFilterDef<T>[], value: string): StatusFilterDef<T> =>
  filters.find((filter) => filter.value === value) ?? filters[0];

// ------------------------------------------------------------------ events

/**
 * Event type wildcards per Events-view category, for `events.list({ type })`. Derived from the category prefixes in
 * `@src/lib/mappers/events`. A wildcard can match events of a more specific category
 * ("charge.*" includes "charge.dispute.created"), so results are still filtered with `getEventCategory`.
 * "other" has no wildcard: it lists all events and filters client-side.
 */
export const EVENT_CATEGORY_TYPES: Record<EventCategory, string[]> = {
  ...(Object.fromEntries(
    CATEGORY_PREFIXES.map(([category, prefixes]) => [category, prefixes.map((prefix) => `${prefix}.*`)]),
  ) as Record<Exclude<EventCategory, "other">, string[]>),
  other: [],
};

export const EVENT_CATEGORY_FILTER_TITLES: Record<EventCategory, string> = {
  payment: "Payments",
  customer: "Customers",
  subscription: "Subscriptions & Invoices",
  payout: "Payouts & Transfers",
  dispute: "Disputes",
  refund: "Refunds",
  account: "Accounts",
  balance: "Balance",
  product: "Products & Prices",
  mandate: "Mandates",
  setup_intent: "Setup Intents",
  source: "Sources",
  other: "Other",
};

/** True when an event belongs to `category` ("all" matches everything). */
export const eventMatchesCategory = (eventType: string, category: EventCategory | "all"): boolean =>
  category === "all" || getEventCategory(eventType) === category;

/**
 * Per-stream position when merging several `events.list` streams: the id of the last event shown from each
 * stream (`after`), and whether the stream is exhausted.
 */
export type EventStreamCursor = Record<string, { after?: string; done: boolean }>;

export type EventStreamPage<T> = { type: string; data: T[]; hasMore: boolean };

/**
 * Merges one page of each stream (each newest first) into one newest-first page without skipping or repeating
 * events. Only events at or after the oldest point every unfinished stream has reached are emitted; the rest are
 * fetched again with the next cursor.
 */
export const mergeEventStreams = <T extends { id: string; created: number }>(
  pages: EventStreamPage<T>[],
  previous: EventStreamCursor = {},
): { data: T[]; cursor: EventStreamCursor; hasMore: boolean } => {
  const unfinished = pages.filter((page) => page.hasMore && page.data.length > 0);
  const threshold = unfinished.length ? Math.max(...unfinished.map((page) => page.data.at(-1)!.created)) : -Infinity;

  const cursor: EventStreamCursor = { ...previous };
  const seen = new Set<string>();
  const emitted: T[] = [];
  for (const page of pages) {
    const kept = page.data.filter((item) => item.created >= threshold);
    const allKept = kept.length === page.data.length;
    cursor[page.type] = {
      after: kept.at(-1)?.id ?? previous[page.type]?.after,
      // A stream that claims more but returned nothing would never advance: treat it as done.
      done: allKept && (!page.hasMore || page.data.length === 0),
    };
    for (const item of kept) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      emitted.push(item);
    }
  }
  emitted.sort((a, b) => b.created - a.created);
  return { data: emitted, cursor, hasMore: Object.values(cursor).some((stream) => !stream.done) };
};

// ------------------------------------------------------------------ retrieved objects (Search Stripe)

export type ObjectSummary = {
  title: string;
  /** Formatted amount, when the object has one. */
  amount?: string;
  status?: string;
  customerId?: string;
  email?: string;
  created?: number;
  /** Dashboard path below the environment's base URL, possibly through a related object. */
  dashboardPath: string | null;
};

const str = (value: unknown): string | undefined => (typeof value === "string" && value ? value : undefined);

const amountOf = (object: Record<string, unknown>): string | undefined => {
  const currency = str(object.currency);
  if (!currency) return undefined;
  for (const field of ["amount", "amount_total", "amount_due", "unit_amount"]) {
    const value = object[field];
    if (typeof value === "number") return formatAmount(value, currency);
  }
  return undefined;
};

/** Related objects whose Dashboard page shows an object that has none of its own, in order of preference. */
const RELATED_FIELDS = ["payment_intent", "charge", "source", "subscription", "customer"];

/** Key facts about a retrieved object for a result row. Reads fields defensively: any Stripe object works. */
export const summarizeObject = (info: StripeObjectInfo, object: unknown): ObjectSummary => {
  const record = isRecord(object) ? object : {};
  const id = str(record.id) ?? "";
  let amount = amountOf(record);
  if (!amount && info.type === "subscription") {
    const total = getRecurringTotal(object as Stripe.Subscription);
    amount = total ? formatRecurringTotal(total) : undefined;
  }
  const customerId = info.type === "customer" ? id : idOf(record.customer);

  let dashboardPath = info.dashboardPath;
  for (const field of dashboardPath ? [] : RELATED_FIELDS) {
    const relatedId = idOf(record[field]);
    const related = relatedId ? classifyStripeId(relatedId) : null;
    if (related?.dashboardPath) {
      dashboardPath = related.dashboardPath;
      break;
    }
  }

  const title =
    str(record.name) ??
    str(record.email) ??
    str(record.description) ??
    str(record.nickname) ??
    str(record.type) ??
    info.label;
  const deleted = record.deleted === true;

  return {
    title: deleted ? `${title} (deleted)` : title,
    amount,
    status: deleted ? "deleted" : str(record.status),
    customerId: customerId || undefined,
    email: str(record.email) ?? str(record.receipt_email) ?? str(record.customer_email),
    created: typeof record.created === "number" ? record.created : undefined,
    dashboardPath,
  };
};
