import type Stripe from "stripe";
import { readDefaultCurrency } from "@src/lib/widgets/account";
import { orderCurrencies, sumByCurrency, type CurrencyAmount } from "@src/lib/widgets/currency";
import { listCapped, type ListPage } from "@src/lib/widgets/list";
import { INCOMING_LOOKBACK_DAYS, INCOMING_MAX_PAGES, WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";
import {
  estimatePayoutAmounts,
  nextScheduledPayoutDate,
  resolveTimeZone,
  type CalendarDate,
  type PayoutScheduleSource,
  type PendingTransactionSource,
} from "@src/lib/widgets/payout-estimate";
import { hasFields, isArrayOf } from "@src/lib/widgets/scoped-cache";
import { daysAgo, getLocalTimeZone } from "@src/lib/widgets/time";

/**
 * The Balance widget's numbers. No Raycast imports here, so this module is unit tested.
 *
 * - Available / incoming: Stripe's `available` and `pending` balance per currency, as returned (incoming can be
 *   negative). Stripe's Dashboard calls the pending balance "Incoming". The account's default currency first, then by
 *   currency code: without exchange rates, amounts in different currencies can't be ranked.
 * - Next payout: the payout with status `pending` or `in_transit` with the earliest `arrival_date`. Without one, the
 *   expected automatic payout from the account's payout schedule (see `payout-estimate`).
 */

export type BalanceSource = Pick<Stripe.Balance, "available" | "pending">;
export type PayoutSource = Pick<Stripe.Payout, "id" | "amount" | "currency" | "status" | "arrival_date">;

/** The fields of the key's own `Stripe.Account` the widget reads. Any `Stripe.Account` satisfies it. */
export type BalanceAccountSource = Pick<Stripe.Account, "default_currency"> & {
  settings?: {
    payouts?: { schedule?: PayoutScheduleSource | null } | null;
    dashboard?: { timezone?: string | null } | null;
  } | null;
};

export type BalanceClient = {
  accounts: { retrieveCurrent(): Promise<BalanceAccountSource> };
  balance: { retrieve(): Promise<BalanceSource> };
  payouts: { list(params: Stripe.PayoutListParams): Promise<ListPage<PayoutSource>> };
  balanceTransactions: {
    list(params: Stripe.BalanceTransactionListParams): Promise<ListPage<PendingTransactionSource>>;
  };
};

export type CurrencyBalance = { currency: string; available: number; pending: number };

export type NextPayout = { id: string; amount: number; currency: string; arrivalDate: number; status: string };

/**
 * The expected automatic payout when Stripe hasn't created one: `scheduled` with the payout date and amount per
 * currency (empty: nothing to pay out; `truncated`: not every incoming transaction was read), `manual` payouts, or
 * `unavailable` when the schedule or transactions couldn't be read (e.g. a restricted key without Account access).
 */
export type PayoutEstimate =
  | { kind: "scheduled"; date: CalendarDate; amounts: CurrencyAmount[]; truncated: boolean }
  | { kind: "manual" }
  | { kind: "unavailable" };

export type BalanceSummary = {
  /** One entry per currency, default currency first, then by code, at most {@link WIDGET_MAX_ITEMS}. */
  currencies: CurrencyBalance[];
  /** Number of currencies in the balance, including any left out of `currencies`. */
  currencyCount: number;
  nextPayout?: NextPayout;
  /** Set when there is no `nextPayout`. */
  payoutEstimate?: PayoutEstimate;
  /** The account's default currency, if it could be read. */
  defaultCurrency?: string;
};

/** Joins available and pending per currency: `defaultCurrency` first, then by currency code. */
export const summarizeBalance = (balance: BalanceSource, defaultCurrency?: string): CurrencyBalance[] => {
  const available = sumByCurrency(balance.available, { keepZero: true });
  const pending = sumByCurrency(balance.pending, { keepZero: true });
  const codes = new Set([...available, ...pending].map((b) => b.currency));
  const amountOf = (list: CurrencyAmount[], code: string) => list.find((b) => b.currency === code)?.amount ?? 0;
  return orderCurrencies(
    [...codes].map((currency) => ({
      currency,
      amount: amountOf(available, currency),
      available: amountOf(available, currency),
      pending: amountOf(pending, currency),
    })),
    defaultCurrency,
    "code",
  ).map(({ currency, available, pending }) => ({ currency, available, pending }));
};

const UPCOMING_PAYOUT_STATUSES = new Set(["pending", "in_transit"]);

/** The upcoming payout arriving first (ties: the larger one), or undefined. */
export const findNextPayout = (payouts: readonly PayoutSource[]): NextPayout | undefined => {
  const upcoming = payouts
    .filter((p) => UPCOMING_PAYOUT_STATUSES.has(p.status))
    .sort((a, b) => a.arrival_date - b.arrival_date || b.amount - a.amount);
  const next = upcoming[0];
  return next
    ? { id: next.id, amount: next.amount, currency: next.currency, arrivalDate: next.arrival_date, status: next.status }
    : undefined;
};

/** Upcoming payouts per status: Stripe filters by one status per request, and few payouts are ever in flight. */
const PAYOUT_LIMIT = 100;

/**
 * The expected payout from the account's schedule, available balance and pending balance transactions created in the
 * last {@link INCOMING_LOOKBACK_DAYS} days (at most {@link INCOMING_MAX_PAGES} pages). Read-only.
 */
export const estimateNextPayout = async (
  client: Pick<BalanceClient, "balanceTransactions">,
  balance: BalanceSource,
  account: BalanceAccountSource | undefined,
  now: Date,
  localTimeZone: string,
): Promise<PayoutEstimate> => {
  const schedule = account?.settings?.payouts?.schedule;
  if (!schedule) return { kind: "unavailable" };
  if (schedule.interval === "manual") return { kind: "manual" };
  const timeZone = resolveTimeZone(account?.settings?.dashboard?.timezone, localTimeZone);
  const date = nextScheduledPayoutDate(now, schedule, timeZone);
  if (!date) return { kind: "unavailable" };
  try {
    const gte = daysAgo(now, INCOMING_LOOKBACK_DAYS);
    const { items, truncated } = await listCapped(
      (params) => client.balanceTransactions.list({ ...params, created: { gte } }),
      { maxPages: INCOMING_MAX_PAGES },
    );
    const amounts = estimatePayoutAmounts({
      available: balance.available,
      transactions: items,
      date,
      defaultCurrency: readDefaultCurrency(account),
    });
    return { kind: "scheduled", date, amounts: amounts.slice(0, WIDGET_MAX_ITEMS), truncated };
  } catch {
    return { kind: "unavailable" };
  }
};

export const loadBalance = async (
  client: BalanceClient,
  now: Date = new Date(),
  localTimeZone: string = getLocalTimeZone(),
): Promise<BalanceSummary> => {
  const [balance, pending, inTransit, account] = await Promise.all([
    client.balance.retrieve(),
    client.payouts.list({ status: "pending", limit: PAYOUT_LIMIT }),
    client.payouts.list({ status: "in_transit", limit: PAYOUT_LIMIT }),
    // Optional: a restricted key without Account read access still gets the balance and created payouts.
    client.accounts.retrieveCurrent().catch(() => undefined),
  ]);
  const defaultCurrency = readDefaultCurrency(account);
  const currencies = summarizeBalance(balance, defaultCurrency);
  const nextPayout = findNextPayout([...pending.data, ...inTransit.data]);
  const payoutEstimate = nextPayout
    ? undefined
    : await estimateNextPayout(client, balance, account, now, localTimeZone);
  return {
    currencies: currencies.slice(0, WIDGET_MAX_ITEMS),
    currencyCount: currencies.length,
    ...(nextPayout ? { nextPayout } : {}),
    ...(payoutEstimate ? { payoutEstimate } : {}),
    ...(defaultCurrency ? { defaultCurrency } : {}),
  };
};

const isPayoutEstimate = (value: unknown): boolean =>
  hasFields(value, { kind: "string" }) &&
  ((value as PayoutEstimate).kind !== "scheduled" ||
    (hasFields(value, { date: "string", truncated: "boolean" }) &&
      isArrayOf((a) => hasFields(a, { currency: "string", amount: "number" }))(
        (value as Extract<PayoutEstimate, { kind: "scheduled" }>).amounts,
      )));

/** Minimal shape check for a cached {@link BalanceSummary}. */
export const isBalanceSummary = (value: unknown): value is BalanceSummary =>
  hasFields(value, { currencyCount: "number" }) &&
  ((value as BalanceSummary).payoutEstimate === undefined ||
    isPayoutEstimate((value as BalanceSummary).payoutEstimate)) &&
  isArrayOf((b) => hasFields(b, { currency: "string", available: "number", pending: "number" }))(
    (value as BalanceSummary).currencies,
  );
