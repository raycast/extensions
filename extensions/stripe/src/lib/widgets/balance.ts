import type Stripe from "stripe";
import { readDefaultCurrency } from "@src/lib/widgets/account";
import { orderCurrencies, sumByCurrency, type CurrencyAmount } from "@src/lib/widgets/currency";
import type { ListPage } from "@src/lib/widgets/list";
import { WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";
import { hasFields, isArrayOf } from "@src/lib/widgets/scoped-cache";

/**
 * The Balance widget's numbers. No Raycast imports here, so this module is unit tested.
 *
 * - Available / incoming: Stripe's `available` and `pending` balance per currency, as returned (incoming can be
 *   negative). Stripe's Dashboard calls the pending balance "Incoming". The account's default currency first, then by
 *   currency code: without exchange rates, amounts in different currencies can't be ranked.
 * - Next payout: the payout with status `pending` or `in_transit` with the earliest `arrival_date`, as Stripe returns
 *   it. Without one, the account's payout schedule as Stripe returns it (`settings.payouts.schedule`). Nothing is
 *   estimated or computed: Stripe's API has no expected-payout date or amount, and the Dashboard's comes from rules
 *   (bank holidays, cut-offs, reserves) the API doesn't expose.
 */

export type BalanceSource = Pick<Stripe.Balance, "available" | "pending">;
export type PayoutSource = Pick<Stripe.Payout, "id" | "amount" | "currency" | "status" | "arrival_date">;

/** The fields of the key's own `Stripe.Account` the widget reads. Any `Stripe.Account` satisfies it. */
export type BalanceAccountSource = Pick<Stripe.Account, "default_currency"> & {
  settings?: { payouts?: { schedule?: PayoutSchedule | null } | null } | null;
};

/** The payout schedule fields Stripe returns, unchanged. */
export type PayoutSchedule = Partial<
  Pick<
    Stripe.Account.Settings.Payouts.Schedule,
    "interval" | "delay_days" | "weekly_anchor" | "weekly_payout_days" | "monthly_anchor" | "monthly_payout_days"
  >
>;

export type BalanceClient = {
  accounts: { retrieveCurrent(): Promise<BalanceAccountSource> };
  balance: { retrieve(): Promise<BalanceSource> };
  payouts: { list(params: Stripe.PayoutListParams): Promise<ListPage<PayoutSource>> };
};

export type CurrencyBalance = { currency: string; available: number; pending: number };

export type NextPayout = { id: string; amount: number; currency: string; arrivalDate: number; status: string };

export type BalanceSummary = {
  /** One entry per currency, default currency first, then by code, at most {@link WIDGET_MAX_ITEMS}. */
  currencies: CurrencyBalance[];
  /** Number of currencies in the balance, including any left out of `currencies`. */
  currencyCount: number;
  nextPayout?: NextPayout;
  /** Stripe's payout schedule, when there is no `nextPayout` and the account could be read. */
  payoutSchedule?: PayoutSchedule;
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

export const loadBalance = async (client: BalanceClient): Promise<BalanceSummary> => {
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
  const schedule = nextPayout ? undefined : account?.settings?.payouts?.schedule;
  const payoutSchedule = schedule ? pickSchedule(schedule) : undefined;
  return {
    currencies: currencies.slice(0, WIDGET_MAX_ITEMS),
    currencyCount: currencies.length,
    ...(nextPayout ? { nextPayout } : {}),
    ...(payoutSchedule ? { payoutSchedule } : {}),
    ...(defaultCurrency ? { defaultCurrency } : {}),
  };
};

/** Copies only the schedule fields Stripe returned, so the cached value holds nothing else. */
const pickSchedule = (schedule: PayoutSchedule): PayoutSchedule => {
  const keys = [
    "interval",
    "delay_days",
    "weekly_anchor",
    "weekly_payout_days",
    "monthly_anchor",
    "monthly_payout_days",
  ] as const;
  return Object.fromEntries(keys.filter((k) => schedule[k] != null).map((k) => [k, schedule[k]])) as PayoutSchedule;
};

/** Minimal shape check for a cached {@link BalanceSummary}. */
export const isBalanceSummary = (value: unknown): value is BalanceSummary =>
  hasFields(value, { currencyCount: "number" }) &&
  ((value as BalanceSummary).payoutSchedule === undefined || hasFields((value as BalanceSummary).payoutSchedule, {})) &&
  isArrayOf((b) => hasFields(b, { currency: "string", available: "number", pending: "number" }))(
    (value as BalanceSummary).currencies,
  );
