import { formatAmount, type FormatAmountOptions } from "@src/lib/money";

/**
 * Per-currency totals for widgets. Amounts in different currencies are never added together, and never compared
 * either: without exchange rates there is no "largest" across currencies. Totals are grouped by currency and ordered
 * by the account's default currency first (Stripe's Dashboard reports in it), then by a rule the card states in its
 * tooltip: number of payments (Volume) or currency code (Balance).
 * No Raycast imports here, so this module is unit tested.
 */

/** A total in one currency, in minor units. `currency` is lower case, as Stripe returns it. */
export type CurrencyAmount = { currency: string; amount: number };

/** A total and how many items it sums. */
export type CurrencyTotal = CurrencyAmount & { count: number };

/** Sums `amount` per currency (lower-cased), by currency code. Zero totals are kept only if `keepZero` is set. */
export const sumByCurrency = (
  items: readonly CurrencyAmount[],
  { keepZero = false }: { keepZero?: boolean } = {},
): CurrencyTotal[] => {
  const totals = new Map<string, CurrencyTotal>();
  for (const { currency, amount } of items) {
    const code = currency.toLowerCase();
    const total = totals.get(code) ?? { currency: code, amount: 0, count: 0 };
    total.amount += amount;
    total.count += 1;
    totals.set(code, total);
  }
  return [...totals.values()]
    .filter((total) => keepZero || total.amount !== 0)
    .sort((a, b) => a.currency.localeCompare(b.currency));
};

/** How currencies without a default one are ordered. */
export type CurrencyOrder = "count" | "code";

/**
 * Orders totals: `preferred` (the account's default currency) first if present, then by `order`: most items first
 * ("count", ties by code) or by currency code ("code").
 */
export const orderCurrencies = <T extends CurrencyAmount & { count?: number }>(
  totals: readonly T[],
  preferred: string | undefined,
  order: CurrencyOrder,
): T[] => {
  const code = preferred?.toLowerCase();
  return [...totals].sort(
    (a, b) =>
      Number(b.currency === code) - Number(a.currency === code) ||
      (order === "count" ? (b.count ?? 0) - (a.count ?? 0) : 0) ||
      a.currency.localeCompare(b.currency),
  );
};

/** What a tooltip says about the order of currencies, e.g. "Default currency (CHF) first, then most payments". */
export const describeCurrencyOrder = (
  currencies: readonly string[],
  defaultCurrency: string | undefined,
  order: CurrencyOrder,
): string => {
  if (currencies.length < 2) return "";
  const rest = order === "count" ? "by most payments" : "by currency code";
  const leads = defaultCurrency && currencies[0] === defaultCurrency.toLowerCase();
  return leads
    ? `Default currency (${defaultCurrency.toUpperCase()}) first, then ${rest}; currencies are not converted`
    : `Currencies ${rest}, not converted`;
};

/** "+1 currency" / "+3 currencies", or "" for none. */
export const formatMoreCurrencies = (count: number): string =>
  count <= 0 ? "" : `+${count} ${count === 1 ? "currency" : "currencies"}`;

export type CurrencySummary = {
  /** The first total, formatted, or `empty` when there is none. */
  value: string;
  /** "+N currencies" when other currencies were left out, else "". */
  more: string;
  /** Every total, formatted, for a tooltip: "$1,500.00 · CHF 49.00". */
  all: string;
};

/**
 * Formats totals (already ordered) for one stat: the first total as the value and how many other currencies there
 * are. `empty` is shown when there are no totals, e.g. "0" for no sales today.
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
