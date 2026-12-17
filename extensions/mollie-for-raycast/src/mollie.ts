import { getPreferenceValues, launchCommand, LaunchType } from "@raycast/api";
import { getAccessToken, showFailureToast, useCachedPromise, withAccessToken } from "@raycast/utils";
import { authorize, client, signedInToken } from "./oauth";

export const withMollie = withAccessToken({ authorize: () => authorize(), client });

// Widgets can't use withMollie, which may open the sign-in flow: they set the token themselves.
let widgetToken: string | undefined;

/** Test or live, so cached data of one never shows in the other. */
export const isTestMode = () => Boolean(getPreferenceValues<Preferences>().testMode);

/**
 * Loads data for a widget when signed in; `signedIn` is false otherwise, so the widget can offer to sign in.
 * `key` keeps each widget's cache apart: the cache is shared by every entry point of the extension.
 */
export function useWidget<T>(key: string, load: () => Promise<T>) {
  return useCachedPromise(
    async (key: string, testMode: boolean) => {
      void key;
      void testMode;
      widgetToken = await signedInToken();
      return widgetToken ? { signedIn: true as const, data: await load() } : { signedIn: false as const };
    },
    [key, isTestMode()],
    { keepPreviousData: true },
  );
}

/** For a widget's "Sign in" action; widgets may only sign in when someone clicks. */
export async function signIn() {
  widgetToken = await authorize(true);
}

// --- Types (only the fields this extension reads) ---

export interface Amount {
  value: string;
  currency: string;
}

export type PaymentStatus = "open" | "pending" | "authorized" | "paid" | "canceled" | "expired" | "failed";

export interface Payment {
  id: string;
  mode: "live" | "test";
  description: string;
  amount: Amount;
  amountRefunded?: Amount;
  amountRemaining?: Amount;
  amountChargedBack?: Amount;
  settlementAmount?: Amount;
  method: string | null;
  status: PaymentStatus;
  isCancelable?: boolean;
  countryCode?: string;
  customerId?: string;
  subscriptionId?: string;
  createdAt: string;
  paidAt?: string;
  details?: {
    consumerName?: string;
    consumerAccount?: string;
    cardHolder?: string;
    cardNumber?: string;
    cardLabel?: string;
    cardCountryCode?: string;
  } | null;
  metadata?: unknown;
  _links: { dashboard: { href: string }; checkout?: { href: string } };
}

export interface PaymentLink {
  id: string;
  mode: "live" | "test";
  description: string;
  amount: Amount | null;
  minimumAmount?: Amount | null;
  archived: boolean;
  reusable?: boolean | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
  _links: { paymentLink: { href: string } };
}

export interface Profile {
  id: string;
  name: string;
  status: string;
}

export interface Method {
  id: string;
  description: string;
  image: { size1x: string; size2x: string; svg: string };
}

type Errorish = { detail?: string; title?: string };

// --- Client ---

const API = "https://api.mollie.com/v2";

// Balances and settlements are live-only: the API rejects `testmode` on them.
const supportsTestmode = (path: string) => !/^\/(balances|settlements)/.test(path);

export async function mollie<T>(
  path: string,
  {
    method = "GET",
    params,
    body,
  }: { method?: string; params?: Record<string, string | undefined>; body?: object } = {},
): Promise<T> {
  const token = widgetToken ?? getAccessToken().token;
  const testmode = isTestMode() && supportsTestmode(path);
  const url = new URL(API + path);
  for (const [key, value] of Object.entries(params ?? {})) if (value) url.searchParams.set(key, value);
  if (testmode && method === "GET") url.searchParams.set("testmode", "true");
  const payload = method === "GET" ? undefined : { ...body, ...(testmode && { testmode: true }) };

  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: payload && Object.keys(payload).length ? JSON.stringify(payload) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = (await response.json()) as T & Errorish;
  if (!response.ok) throw new Error(data.detail || data.title || `Mollie returned ${response.status}`);
  return data;
}

type Page<T> = { _embedded?: Record<string, T[]>; _links: { next: { href: string } | null } };

/** One page of a list endpoint; `next` is the cursor for the page after it. */
export async function list<T>(path: string, params: Record<string, string | undefined> = {}, from?: string) {
  const page = await mollie<Page<T>>(path, { params: { limit: "250", ...params, from } });
  const items = Object.values(page._embedded ?? {})[0] ?? [];
  const next = page._links.next ? (new URL(page._links.next.href).searchParams.get("from") ?? undefined) : undefined;
  return { items, next };
}

/** Pages back through a newest-first list until items are older than `since`. */
export async function listSince<T extends { createdAt: string }>(path: string, since: Date, maxPages = 10) {
  const all: T[] = [];
  let from: string | undefined;
  // ponytail: capped at maxPages × 250 items; a balance report would scale better for very busy accounts.
  for (let i = 0; i < maxPages; i++) {
    const { items, next } = await list<T>(path, {}, from);
    all.push(...items);
    if (!next || !items.length || new Date(items[items.length - 1].createdAt) < since) break;
    from = next;
  }
  const partial = all.length === maxPages * 250 && new Date(all[all.length - 1].createdAt) >= since;
  return Object.assign(
    all.filter((item) => new Date(item.createdAt) >= since),
    { partial }, // true when the page cap cut the list short
  );
}

/** Payments paid since `since`. They can be created well before they're paid (bank transfers, direct debit), so this looks back further. */
export async function listPaidSince(since: Date, maxPages = 10) {
  const payments = await listSince<Payment>("/payments", new Date(since.getTime() - 14 * 86_400_000), maxPages);
  const paid = payments.filter((p) => p.paidAt && new Date(p.paidAt) >= since);
  return Object.assign(paid, { partial: payments.partial });
}

/** Every page of a list, eg. all payments in one payout. */
export async function listAll<T>(path: string, maxPages = 40) {
  const all: T[] = [];
  let from: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const { items, next } = await list<T>(path, {}, from);
    all.push(...items);
    from = next;
    if (!next) break;
  }
  return Object.assign(all, { partial: Boolean(from) }); // true when the page cap cut the list short
}

/** Puts a record fetched by ID at the top of a list that doesn't hold it, eg. one older than the loaded pages. */
export function withFound<T extends { id: string }>(items: T[], found?: T) {
  return found && !items.some((item) => item.id === found.id) ? [found, ...items] : items;
}

/** Profiles you can create things on. OAuth needs a `profileId` on every create. */
export function useProfiles() {
  return useCachedPromise(async () => {
    const { items } = await list<Profile>("/profiles");
    return items.filter((p) => p.status !== "blocked");
  });
}

/** Paginated list hook for Raycast's `List pagination`. */
export function useList<T>(path: string, params: Record<string, string> = {}, execute = true) {
  return useCachedPromise(
    (path: string, params: Record<string, string>, testMode: boolean) =>
      async ({ cursor }: { page: number; cursor?: string }) => {
        void testMode;
        const { items, next } = await list<T>(path, params, cursor);
        return { data: items, hasMore: Boolean(next), cursor: next };
      },
    [path, params, isTestMode()],
    { keepPreviousData: true, execute },
  );
}

// --- Revenue ---

export function startOfDay(daysAgo = 0) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
}

export interface Revenue {
  count: number;
  totals: Record<string, number>; // per currency
  counts: Record<string, number>; // payments per currency
  byMethod: Record<string, { count: number; totals: Record<string, number> }>;
}

/** Gross revenue of payments paid in [from, until). Payments are created before they're paid, so pass a list fetched a bit earlier than `from`. */
export function revenue(payments: Payment[], from: Date, until = new Date(8.64e15)): Revenue {
  const result: Revenue = { count: 0, totals: {}, counts: {}, byMethod: {} };
  for (const payment of payments) {
    if (!payment.paidAt) continue;
    const paidAt = new Date(payment.paidAt);
    if (paidAt < from || paidAt >= until) continue;
    const { currency, value } = payment.amount;
    const method = (result.byMethod[payment.method ?? "other"] ??= { count: 0, totals: {} });
    result.count++;
    method.count++;
    result.totals[currency] = (result.totals[currency] ?? 0) + Number(value);
    result.counts[currency] = (result.counts[currency] ?? 0) + 1;
    method.totals[currency] = (method.totals[currency] ?? 0) + Number(value);
  }
  return result;
}

/** The currency with the most revenue. */
export function largest(totals: Record<string, number>) {
  return Object.entries(totals).sort(([, a], [, b]) => b - a)[0]?.[0];
}

/** An API amount, with as many decimals as the currency has (none for JPY, three for KWD). */
export function toAmount(value: number, currency: string): Amount {
  const digits = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits;
  return { currency, value: value.toFixed(digits) };
}

/** Today against yesterday, for the menu bar and widgets. Fetch with `listPaidSince(startOfDay(7))`. */
export function summary(payments: Payment[], mainCurrency?: string) {
  const today = revenue(payments, startOfDay(0));
  const yesterday = revenue(payments, startOfDay(1), startOfDay(0));
  const sameTimeYesterday = new Date();
  sameTimeYesterday.setDate(sameTimeYesterday.getDate() - 1); // a calendar day, so DST changes don't shift it
  const yesterdaySoFar = revenue(payments, startOfDay(1), sameTimeYesterday);
  const week = revenue(payments, startOfDay(6));
  const currency = mainCurrency ?? largest(week.totals) ?? "EUR";
  const now = today.totals[currency] ?? 0;
  const before = yesterdaySoFar.totals[currency] ?? 0;
  const change = before > 0 ? Math.round(((now - before) / before) * 100) : undefined;
  return { today, yesterday, yesterdaySoFar, week, currency, change };
}

export interface Balance {
  id: string;
  currency: string;
  status: string;
  description?: string;
  availableAmount: Amount;
  pendingAmount: Amount;
  transferFrequency: string;
  transferThreshold?: Amount;
  transferDestination?: { bankAccount?: string; beneficiaryName?: string } | null;
}

/** An action that opens another command of this extension, and says so when that fails, eg. when it's disabled. */
export function launch(name: string) {
  return async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated });
    } catch (error) {
      showFailureToast(error, { title: "Couldn't open the command" });
    }
  };
}
