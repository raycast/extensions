import { formatAmount, toMajorUnits, type FormatAmountOptions } from "@src/lib/money";

/**
 * Per-currency totals for widgets. Amounts in different currencies are never added together: they are grouped by
 * currency, and a card shows the largest group with a "+N currencies" note.
 * No Raycast imports here, so this module is unit tested.
 */

/** A total in one currency, in minor units. `currency` is lower case, as Stripe returns it. */
export type CurrencyAmount = { currency: string; amount: number };

/**
 * Orders totals largest first. Different currencies have no common unit without exchange rates, so "largest" compares
 * amounts in major units (1,500.00 USD > 49.00 CHF), then the currency code for a stable order.
 */
export const compareByMajorAmountDesc = (a: CurrencyAmount, b: CurrencyAmount): number =>
  toMajorUnits(b.amount, b.currency) - toMajorUnits(a.amount, a.currency) || a.currency.localeCompare(b.currency);

/** Sums `amount` per currency (lower-cased), largest first. Zero totals are kept only if `keepZero` is set. */
export const sumByCurrency = (
  items: readonly CurrencyAmount[],
  { keepZero = false }: { keepZero?: boolean } = {},
): CurrencyAmount[] => {
  const totals = new Map<string, number>();
  for (const { currency, amount } of items) {
    const code = currency.toLowerCase();
    totals.set(code, (totals.get(code) ?? 0) + amount);
  }
  return [...totals]
    .map(([currency, amount]) => ({ currency, amount }))
    .filter((total) => keepZero || total.amount !== 0)
    .sort(compareByMajorAmountDesc);
};

/**
 * Puts `preferred` (the account's default currency, which Stripe's Dashboard reports in) first if present, keeping the
 * rest in their order. Without it, the largest total (in major units) leads.
 */
export const preferCurrency = (totals: readonly CurrencyAmount[], preferred: string | undefined): CurrencyAmount[] => {
  const code = preferred?.toLowerCase();
  const index = code ? totals.findIndex((t) => t.currency === code) : -1;
  if (index <= 0) return [...totals];
  return [totals[index], ...totals.slice(0, index), ...totals.slice(index + 1)];
};

/** "+1 currency" / "+3 currencies", or "" for none. */
export const formatMoreCurrencies = (count: number): string =>
  count <= 0 ? "" : `+${count} ${count === 1 ? "currency" : "currencies"}`;

export type CurrencySummary = {
  /** The largest total, formatted, or `empty` when there is none. */
  value: string;
  /** "+N currencies" when other currencies were left out, else "". */
  more: string;
  /** Every total, formatted, for a tooltip: "$1,500.00 · CHF 49.00". */
  all: string;
};

/**
 * Formats totals (already grouped, largest first) for one stat: the first total as the value and how many other
 * currencies there are. `empty` is shown when there are no totals, e.g. "0" for no sales today.
 */
export const summarizeCurrencies = (
  totals: readonly CurrencyAmount[],
  empty: string,
  options: FormatAmountOptions = {},
): CurrencySummary => {
  const [first, ...rest] = totals;
  return {
    value: first ? formatAmount(first.amount, first.currency, options) : empty,
    more: formatMoreCurrencies(rest.length),
    all: totals.map((t) => formatAmount(t.amount, t.currency, options)).join(" · "),
  };
};
