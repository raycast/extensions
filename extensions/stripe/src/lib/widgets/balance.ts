import type Stripe from "stripe";
import { loadDefaultCurrency, type AccountCurrencyClient } from "@src/lib/widgets/account";
import { compareByMajorAmountDesc, sumByCurrency, type CurrencyAmount } from "@src/lib/widgets/currency";
import type { ListPage } from "@src/lib/widgets/list";
import { WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";

/**
 * The Balance widget's numbers. No Raycast imports here, so this module is unit tested.
 *
 * - Available / pending: Stripe's balance per currency, as returned (pending can be negative). The account's default
 *   currency first, then the largest available amount (in major units: there are no exchange rates here).
 * - Next payout: the payout with status `pending` or `in_transit` with the earliest `arrival_date`.
 */

export type BalanceSource = Pick<Stripe.Balance, "available" | "pending">;
export type PayoutSource = Pick<Stripe.Payout, "id" | "amount" | "currency" | "status" | "arrival_date">;

export type BalanceClient = AccountCurrencyClient & {
  balance: { retrieve(): Promise<BalanceSource> };
  payouts: { list(params: Stripe.PayoutListParams): Promise<ListPage<PayoutSource>> };
};

export type CurrencyBalance = { currency: string; available: number; pending: number };

export type NextPayout = { id: string; amount: number; currency: string; arrivalDate: number; status: string };

export type BalanceSummary = {
  /** One entry per currency, largest available first, at most {@link WIDGET_MAX_ITEMS}. */
  currencies: CurrencyBalance[];
  /** Number of currencies in the balance, including any left out of `currencies`. */
  currencyCount: number;
  nextPayout?: NextPayout;
};

/** Joins available and pending per currency: `defaultCurrency` first, then by available amount, largest first. */
export const summarizeBalance = (balance: BalanceSource, defaultCurrency?: string): CurrencyBalance[] => {
  const available = sumByCurrency(balance.available, { keepZero: true });
  const pending = sumByCurrency(balance.pending, { keepZero: true });
  const codes = new Set([...available, ...pending].map((b) => b.currency));
  const amountOf = (list: CurrencyAmount[], code: string) => list.find((b) => b.currency === code)?.amount ?? 0;
  return [...codes]
    .map((currency) => ({ currency, available: amountOf(available, currency), pending: amountOf(pending, currency) }))
    .sort(
      (a, b) =>
        Number(b.currency === defaultCurrency) - Number(a.currency === defaultCurrency) ||
        compareByMajorAmountDesc(
          { currency: a.currency, amount: a.available },
          { currency: b.currency, amount: b.available },
        ) ||
        compareByMajorAmountDesc(
          { currency: a.currency, amount: a.pending },
          { currency: b.currency, amount: b.pending },
        ),
    );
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
  const [balance, pending, inTransit, defaultCurrency] = await Promise.all([
    client.balance.retrieve(),
    client.payouts.list({ status: "pending", limit: PAYOUT_LIMIT }),
    client.payouts.list({ status: "in_transit", limit: PAYOUT_LIMIT }),
    loadDefaultCurrency(client),
  ]);
  const currencies = summarizeBalance(balance, defaultCurrency);
  return {
    currencies: currencies.slice(0, WIDGET_MAX_ITEMS),
    currencyCount: currencies.length,
    nextPayout: findNextPayout([...pending.data, ...inTransit.data]),
  };
};
