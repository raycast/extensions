import type Stripe from "stripe";
import { loadDefaultCurrency, type AccountCurrencyClient } from "@src/lib/widgets/account";
import { WIDGET_DAY_MAX_PAGES } from "@src/lib/widgets/constants";
import { orderCurrencies, sumByCurrency, type CurrencyTotal } from "@src/lib/widgets/currency";
import { listCapped, type ListPage } from "@src/lib/widgets/list";
import { hasFields, isArrayOf, isCurrencyAmount } from "@src/lib/widgets/scoped-cache";
import { formatShortDate, startOfLocalDay } from "@src/lib/widgets/time";

/**
 * The Today widget's numbers. No Raycast imports here, so this module is unit tested.
 *
 * Definitions, for charges and refunds created since local midnight (`created[gte]`):
 * - Gross volume: sum of `amount_captured` of charges with status `succeeded` and `captured` true, per currency.
 *   Uncaptured authorizations are not volume yet, and a partial capture counts what was captured. Refunds are not
 *   subtracted.
 * - Successful payments: number of those charges.
 * - Refunded: sum of `amount` of refunds with status `succeeded` or `pending`, per currency (failed and canceled
 *   refunds returned no money).
 * - Failed payments: number of charges with status `failed`.
 *
 * Totals are never added or compared across currencies. The account's default currency leads (Stripe's Dashboard
 * reports in it), then the currencies with the most payments.
 */

export type TodayCharge = Pick<
  Stripe.Charge,
  "id" | "amount" | "amount_captured" | "captured" | "currency" | "status" | "created"
>;
export type TodayRefund = Pick<Stripe.Refund, "id" | "amount" | "currency" | "status" | "created">;

export type TodayClient = AccountCurrencyClient & {
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<TodayCharge>> };
  refunds: { list(params: Stripe.RefundListParams): Promise<ListPage<TodayRefund>> };
};

/** What the Today card shows. Kept small: it is cached between refreshes. */
export type TodaySummary = {
  /** Gross volume per currency (`count`: payments), default currency first, then most payments first. */
  gross: CurrencyTotal[];
  succeeded: number;
  failed: number;
  /** Refunded per currency, default currency first, then most refunds first. */
  refunded: CurrencyTotal[];
  /** Charges hit the page cap: gross volume and the counts are lower bounds. */
  chargesTruncated: boolean;
  /** Refunds hit the page cap: refunded is a lower bound. */
  refundsTruncated: boolean;
  /** Start of the day the numbers are for, unix seconds. */
  since: number;
  /** The account's default currency, if it could be read. */
  defaultCurrency?: string;
};

const COUNTED_REFUND_STATUSES = new Set(["succeeded", "pending"]);

/** Whether a charge is gross volume: succeeded and captured (an uncaptured authorization is not). */
const isCapturedSale = (charge: TodayCharge): boolean => charge.status === "succeeded" && charge.captured === true;

export const summarizeToday = (
  charges: readonly TodayCharge[],
  refunds: readonly TodayRefund[],
  since: number,
  options: { chargesTruncated?: boolean; refundsTruncated?: boolean; defaultCurrency?: string } = {},
): TodaySummary => {
  const { chargesTruncated = false, refundsTruncated = false, defaultCurrency } = options;
  const today = <T extends { created: number }>(items: readonly T[]) => items.filter((i) => i.created >= since);
  const sales = today(charges).filter(isCapturedSale);
  return {
    gross: orderCurrencies(
      sumByCurrency(sales.map((c) => ({ currency: c.currency, amount: c.amount_captured }))),
      defaultCurrency,
      "count",
    ),
    succeeded: sales.length,
    failed: today(charges).filter((c) => c.status === "failed").length,
    refunded: orderCurrencies(
      sumByCurrency(today(refunds).filter((r) => COUNTED_REFUND_STATUSES.has(r.status ?? ""))),
      defaultCurrency,
      "count",
    ),
    chargesTruncated,
    refundsTruncated,
    since,
    ...(defaultCurrency ? { defaultCurrency } : {}),
  };
};

/** Reads today's charges and refunds (capped) and summarises them. `now` and `timeZone` decide where today starts. */
export const loadToday = async (client: TodayClient, now: Date, timeZone?: string): Promise<TodaySummary> => {
  const since = startOfLocalDay(now, timeZone);
  const cap = { maxPages: WIDGET_DAY_MAX_PAGES };
  const [charges, refunds, defaultCurrency] = await Promise.all([
    listCapped<TodayCharge>((page) => client.charges.list({ ...page, created: { gte: since } }), cap),
    listCapped<TodayRefund>((page) => client.refunds.list({ ...page, created: { gte: since } }), cap),
    loadDefaultCurrency(client),
  ]);
  return summarizeToday(charges.items, refunds.items, since, {
    chargesTruncated: charges.truncated,
    refundsTruncated: refunds.truncated,
    defaultCurrency,
  });
};

const isTotals = isArrayOf(isCurrencyAmount);

/** Minimal shape check for a cached {@link TodaySummary}. */
export const isTodaySummary = (value: unknown): value is TodaySummary =>
  hasFields(value, {
    succeeded: "number",
    failed: "number",
    since: "number",
    chargesTruncated: "boolean",
    refundsTruncated: "boolean",
  }) &&
  isTotals((value as TodaySummary).gross) &&
  isTotals((value as TodaySummary).refunded);

/**
 * When a summary is for an earlier day than the one `now` is in (no refresh has succeeded since midnight): "Yesterday"
 * or its date ("Tue, 8 Dec"). Undefined for today's.
 */
export const describeEarlierDay = (
  summary: Pick<TodaySummary, "since">,
  now: Date | number,
  options: { timeZone?: string; locale?: string } = {},
): string | undefined => {
  const today = startOfLocalDay(now, options.timeZone);
  if (summary.since >= today) return undefined;
  const yesterday = startOfLocalDay((today - 1) * 1000, options.timeZone);
  return summary.since === yesterday ? "Yesterday" : formatShortDate(summary.since, options.locale, options.timeZone);
};
