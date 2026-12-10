import type Stripe from "stripe";
import { loadDefaultCurrency, type AccountCurrencyClient } from "@src/lib/widgets/account";
import { preferCurrency, sumByCurrency, type CurrencyAmount } from "@src/lib/widgets/currency";
import { listCapped, type ListPage } from "@src/lib/widgets/list";
import { startOfLocalDay } from "@src/lib/widgets/time";

/**
 * The Today widget's numbers. No Raycast imports here, so this module is unit tested.
 *
 * Definitions, for charges and refunds created since local midnight (`created[gte]`):
 * - Gross volume: sum of `amount` of charges with status `succeeded`, per currency. Refunds are not subtracted.
 * - Successful payments: number of those charges.
 * - Refunded: sum of `amount` of refunds with status `succeeded` or `pending`, per currency (failed and canceled
 *   refunds returned no money).
 * - Failed payments: number of charges with status `failed`.
 *
 * Totals are never added across currencies. The account's default currency leads (Stripe's Dashboard reports in it),
 * then the largest totals.
 */

export type TodayCharge = Pick<Stripe.Charge, "id" | "amount" | "currency" | "status" | "created">;
export type TodayRefund = Pick<Stripe.Refund, "id" | "amount" | "currency" | "status" | "created">;

export type TodayClient = AccountCurrencyClient & {
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<TodayCharge>> };
  refunds: { list(params: Stripe.RefundListParams): Promise<ListPage<TodayRefund>> };
};

/** What the Today card shows. Kept small: it is cached between refreshes. */
export type TodaySummary = {
  /** Gross volume per currency, default currency first, then largest first. */
  gross: CurrencyAmount[];
  succeeded: number;
  failed: number;
  /** Refunded per currency, in the same order. */
  refunded: CurrencyAmount[];
  /** Charges or refunds hit the page cap: the numbers are lower bounds. */
  truncated: boolean;
  /** Start of the day the numbers are for, unix seconds. */
  since: number;
  /** The account's default currency, if it could be read. */
  defaultCurrency?: string;
};

const COUNTED_REFUND_STATUSES = new Set(["succeeded", "pending"]);

export const summarizeToday = (
  charges: readonly TodayCharge[],
  refunds: readonly TodayRefund[],
  since: number,
  options: { truncated?: boolean; defaultCurrency?: string } = {},
): TodaySummary => {
  const { truncated = false, defaultCurrency } = options;
  const today = <T extends { created: number }>(items: readonly T[]) => items.filter((i) => i.created >= since);
  const succeeded = today(charges).filter((c) => c.status === "succeeded");
  return {
    gross: preferCurrency(sumByCurrency(succeeded), defaultCurrency),
    succeeded: succeeded.length,
    failed: today(charges).filter((c) => c.status === "failed").length,
    refunded: preferCurrency(
      sumByCurrency(today(refunds).filter((r) => COUNTED_REFUND_STATUSES.has(r.status ?? ""))),
      defaultCurrency,
    ),
    truncated,
    since,
    ...(defaultCurrency ? { defaultCurrency } : {}),
  };
};

/** Reads today's charges and refunds (capped) and summarises them. `now` and `timeZone` decide where today starts. */
export const loadToday = async (client: TodayClient, now: Date, timeZone?: string): Promise<TodaySummary> => {
  const since = startOfLocalDay(now, timeZone);
  const [charges, refunds, defaultCurrency] = await Promise.all([
    listCapped<TodayCharge>((page) => client.charges.list({ ...page, created: { gte: since } })),
    listCapped<TodayRefund>((page) => client.refunds.list({ ...page, created: { gte: since } })),
    loadDefaultCurrency(client),
  ]);
  return summarizeToday(charges.items, refunds.items, since, {
    truncated: charges.truncated || refunds.truncated,
    defaultCurrency,
  });
};
