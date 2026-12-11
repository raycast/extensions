import type Stripe from "stripe";
import { classifyWidgetError } from "@src/lib/widgets/errors";
import { loadDefaultCurrency, type AccountCurrencyClient } from "@src/lib/widgets/account";
import { PERIOD_MAX_PAGES } from "@src/lib/widgets/constants";
import { orderCurrencies, sumByCurrency, type CurrencyTotal } from "@src/lib/widgets/currency";
import { listCapped, type ListPage } from "@src/lib/widgets/list";
import { hasFields, isArrayOf, isCurrencyAmount } from "@src/lib/widgets/scoped-cache";
import {
  formatMonthYear,
  formatShortDate,
  getLocalTimeZone,
  startOfPeriod,
  startOfPreviousPeriod,
  WIDGET_PERIODS,
  type WidgetPeriod,
} from "@src/lib/widgets/time";

/**
 * The Volume widget's numbers.
 *
 * Definitions, for charges and refunds created since the start of the period (`created[gte]`): local midnight today,
 * Monday 00:00 this week, or the 1st 00:00 this month (see `startOfPeriod`):
 * - Gross volume: sum of `amount_captured` of charges with status `succeeded` and `captured` true, per currency.
 *   Uncaptured authorizations are not volume yet, and a partial capture counts what was captured. Refunds are not
 *   subtracted.
 * - Successful payments: number of those charges.
 * - Refunded: sum of `amount` of refunds with status `succeeded` or `pending`, per currency (failed and canceled
 *   refunds returned no money). A key without Refunds read access gets no refunded total (`null`), the rest as usual.
 * - Failed payments: number of charges with status `failed`.
 *
 * Totals are never added or compared across currencies. The account's default currency leads (Stripe's Dashboard
 * reports in it), then the currencies with the most payments.
 */

export type VolumeCharge = Pick<
  Stripe.Charge,
  "id" | "amount" | "amount_captured" | "captured" | "currency" | "status" | "created"
>;
export type VolumeRefund = Pick<Stripe.Refund, "id" | "amount" | "currency" | "status" | "created">;

export type VolumeClient = AccountCurrencyClient & {
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<VolumeCharge>> };
  refunds: { list(params: Stripe.RefundListParams): Promise<ListPage<VolumeRefund>> };
};

/** What the Volume card shows. Kept small: it is cached between refreshes. */
export type VolumeSummary = {
  /** Gross volume per currency (`count`: payments), default currency first, then most payments first. */
  gross: CurrencyTotal[];
  succeeded: number;
  failed: number;
  /**
   * Refunded per currency, default currency first, then most refunds first; `null` when the key can't read refunds.
   */
  refunded: CurrencyTotal[] | null;
  /** Charges hit the page cap: gross volume and the counts are lower bounds. */
  chargesTruncated: boolean;
  /** Refunds hit the page cap: refunded is a lower bound. */
  refundsTruncated: boolean;
  /** The period the numbers are for. */
  period: WidgetPeriod;
  /** Start of the period the numbers are for, unix seconds. */
  since: number;
  /** The account's default currency, if it could be read. */
  defaultCurrency?: string;
};

const COUNTED_REFUND_STATUSES = new Set(["succeeded", "pending"]);

/** Whether a charge is gross volume: succeeded and captured (an uncaptured authorization is not). */
const isCapturedSale = (charge: VolumeCharge): boolean => charge.status === "succeeded" && charge.captured === true;

export const summarizeVolume = (
  charges: readonly VolumeCharge[],
  refunds: readonly VolumeRefund[] | null,
  since: number,
  options: {
    period?: WidgetPeriod;
    chargesTruncated?: boolean;
    refundsTruncated?: boolean;
    defaultCurrency?: string;
  } = {},
): VolumeSummary => {
  const { period = "today", chargesTruncated = false, refundsTruncated = false, defaultCurrency } = options;
  const inPeriod = <T extends { created: number }>(items: readonly T[]) => items.filter((i) => i.created >= since);
  const sales = inPeriod(charges).filter(isCapturedSale);
  return {
    gross: orderCurrencies(
      sumByCurrency(sales.map((c) => ({ currency: c.currency, amount: c.amount_captured }))),
      defaultCurrency,
      "count",
    ),
    succeeded: sales.length,
    failed: inPeriod(charges).filter((c) => c.status === "failed").length,
    refunded:
      refunds &&
      orderCurrencies(
        sumByCurrency(inPeriod(refunds).filter((r) => COUNTED_REFUND_STATUSES.has(r.status ?? ""))),
        defaultCurrency,
        "count",
      ),
    chargesTruncated,
    refundsTruncated,
    period,
    since,
    ...(defaultCurrency ? { defaultCurrency } : {}),
  };
};

export type VolumeLoadOptions = {
  /** Decides, with `now`, where the period starts. Defaults to the local time zone. */
  timeZone?: string;
  /** Unix ms after which no further list page is requested (see `listCapped`). */
  deadline?: number;
};

/**
 * Reads the period's charges and refunds (capped per period) and summarizes them. A permission error on refunds
 * leaves out the refunded total; any other error fails the load.
 */
export const loadVolume = async (
  client: VolumeClient,
  now: Date,
  period: WidgetPeriod,
  { timeZone, deadline }: VolumeLoadOptions = {},
): Promise<VolumeSummary> => {
  const since = startOfPeriod(now, period, timeZone);
  const cap = { maxPages: PERIOD_MAX_PAGES[period], deadline };
  const readRefunds = async () => {
    try {
      return await listCapped<VolumeRefund>((page) => client.refunds.list({ ...page, created: { gte: since } }), cap);
    } catch (error) {
      if (classifyWidgetError(error) === "permission") return null;
      throw error;
    }
  };
  const [charges, refunds, defaultCurrency] = await Promise.all([
    listCapped<VolumeCharge>((page) => client.charges.list({ ...page, created: { gte: since } }), cap),
    readRefunds(),
    loadDefaultCurrency(client),
  ]);
  return summarizeVolume(charges.items, refunds?.items ?? null, since, {
    period,
    chargesTruncated: charges.truncated,
    refundsTruncated: refunds?.truncated ?? false,
    defaultCurrency,
  });
};

export type GrossVolumeClient = AccountCurrencyClient & {
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<VolumeCharge>> };
};

/** The period's gross volume only, as the Volume widget counts it: charges (capped per period) and the default currency. */
export type GrossVolume = Pick<VolumeSummary, "gross" | "chargesTruncated" | "period" | "since" | "defaultCurrency">;

/** Reads the period's charges and the default currency, without refunds: for cards that show gross volume only. */
export const loadGrossVolume = async (
  client: GrossVolumeClient,
  now: Date,
  period: WidgetPeriod,
  { timeZone, deadline }: VolumeLoadOptions = {},
): Promise<GrossVolume> => {
  const since = startOfPeriod(now, period, timeZone);
  const [charges, defaultCurrency] = await Promise.all([
    listCapped<VolumeCharge>((page) => client.charges.list({ ...page, created: { gte: since } }), {
      maxPages: PERIOD_MAX_PAGES[period],
      deadline,
    }),
    loadDefaultCurrency(client),
  ]);
  const { gross, chargesTruncated } = summarizeVolume(charges.items, [], since, {
    period,
    chargesTruncated: charges.truncated,
    defaultCurrency,
  });
  return { gross, chargesTruncated, period, since, ...(defaultCurrency ? { defaultCurrency } : {}) };
};

const isTotals = isArrayOf(isCurrencyAmount);

/** Minimal shape check for a cached {@link VolumeSummary}. */
export const isVolumeSummary = (value: unknown): value is VolumeSummary =>
  hasFields(value, {
    succeeded: "number",
    failed: "number",
    period: "string",
    since: "number",
    chargesTruncated: "boolean",
    refundsTruncated: "boolean",
  }) &&
  WIDGET_PERIODS.includes((value as VolumeSummary).period) &&
  isTotals((value as VolumeSummary).gross) &&
  ((value as VolumeSummary).refunded === null || isTotals((value as VolumeSummary).refunded));

/** A shape check that also rejects a summary for another period: switching the preference never shows stale numbers. */
export const isVolumeSummaryFor =
  (period: WidgetPeriod) =>
  (value: unknown): value is VolumeSummary =>
    isVolumeSummary(value) && value.period === period;

/**
 * How each period is named: in sentences ("Gross volume this week"), in the headline title ("CHF · Week":
 * short, so a three-column card still shows it whole), and the one before.
 */
export const PERIOD_LABELS: Record<WidgetPeriod, { phrase: string; title: string; previous: string }> = {
  today: { phrase: "today", title: "Today", previous: "Yesterday" },
  week: { phrase: "this week", title: "Week", previous: "Last Week" },
  month: { phrase: "this month", title: "Month", previous: "Last Month" },
};

/**
 * When numbers that start at `since` are for an earlier period than the one `now` is in (no refresh has succeeded since
 * the period changed): "Yesterday", "Last Week" or "Last Month" for the one before, else its start ("Tue 8 Dec",
 * "Week of Mon 23 Nov", "Oct 2026"). Undefined for the current period's.
 */
export const describeEarlierPeriod = (
  summary: { since: number; period: WidgetPeriod },
  now: Date | number,
  options: { timeZone?: string; locale?: string } = {},
): string | undefined => {
  const { period } = summary;
  const timeZone = options.timeZone ?? getLocalTimeZone();
  const current = startOfPeriod(now, period, timeZone);
  if (summary.since >= current) return undefined;
  if (summary.since === startOfPreviousPeriod(current, period, timeZone)) return PERIOD_LABELS[period].previous;
  switch (period) {
    case "today":
      return formatShortDate(summary.since, options.locale, timeZone);
    case "week":
      return `Week of ${formatShortDate(summary.since, options.locale, timeZone)}`;
    case "month":
      return formatMonthYear(summary.since, options.locale, timeZone);
  }
};
