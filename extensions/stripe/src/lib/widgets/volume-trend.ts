import { formatAmount, toMajorUnits } from "@src/lib/money";
import { loadDefaultCurrency, type AccountCurrencyClient } from "@src/lib/widgets/account";
import { MAX_CURRENCY_STATS } from "@src/lib/widgets/constants";
import { describeCurrencyOrder, orderCurrencies, sumByCurrency } from "@src/lib/widgets/currency";
import { listCapped, type ListPage } from "@src/lib/widgets/list";
import { hasFields, isArrayOf } from "@src/lib/widgets/scoped-cache";
import { formatDayMonth, getLocalTimeZone, startOfLocalDay, startOfPreviousPeriod } from "@src/lib/widgets/time";
import { formatHeadlineTitle, formatStatAmount, type StatAccount } from "@src/lib/widgets/view";
import { summarizeVolume, type VolumeCharge } from "@src/lib/widgets/volume";
import type Stripe from "stripe";

/**
 * The Volume Trend widget: gross volume per local day for the last N days (ending today), per currency, compared with
 * the N days before. No Raycast imports here, so this module is unit tested.
 *
 * Gross volume is the Volume widget's (`summarizeVolume`): `amount_captured` of succeeded, captured charges, refunds not
 * subtracted. Days are local calendar days (midnight to midnight, DST-safe via `startOfLocalDay`); today is the day so
 * far. Currencies are never added or compared.
 *
 * The 2N days of charges are read newest first with a page cap, so a cap cuts the oldest days. A day the read didn't
 * fully cover has no value (`null`, a gap in the chart), never a zero, and the comparison with the previous N days is
 * left out unless every one of those days was covered.
 */

/** The chart lengths the `days` preference offers. */
export const TREND_DAYS = [7, 14, 30] as const;
export type TrendDays = (typeof TREND_DAYS)[number];

/** The `days` preference, or 14 for anything else (unset, or a value from an older build). */
export const parseTrendDays = (value: unknown): TrendDays => TREND_DAYS.find((d) => String(d) === String(value)) ?? 14;

/**
 * List requests per refresh for the charges of 2N days: 30 pages, 3,000 charges (50 a day over 60 days, 100 a day over
 * 30). Requests are sequential and the widget refreshes every 30 minutes, far below Stripe's read rate limit. A busier
 * account loses its oldest days (gaps, and no comparison), never a wrong total.
 */
export const VOLUME_TREND_MAX_PAGES = 30;

export type VolumeTrendClient = AccountCurrencyClient & {
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<VolumeCharge>> };
};

/** One currency's gross volume per day, oldest first: `2 * days` values, `null` for a day the read didn't cover. */
export type CurrencyTrend = { currency: string; daily: (number | null)[] };

/** What the Volume Trend card shows. Kept small: it is cached between refreshes. */
export type VolumeTrendSummary = {
  days: TrendDays;
  /** Start of each of the `2 * days` local days, unix seconds, oldest first; the last is today. */
  dayStarts: number[];
  /** Currencies with gross volume in those days, default currency first, then by code. */
  currencies: CurrencyTrend[];
  /** Charges hit the page cap: the oldest days were not (fully) read. */
  truncated: boolean;
  defaultCurrency?: string;
};

/** The starts of the `count` local days ending with the one containing `now` (unix seconds, oldest first). */
export const localDayStarts = (now: Date | number, count: number, timeZone: string = getLocalTimeZone()): number[] => {
  const starts = [startOfLocalDay(now, timeZone)];
  while (starts.length < count) starts.unshift(startOfPreviousPeriod(starts[0], "today", timeZone));
  return starts;
};

/** Index of the day that contains `created` (unix seconds), or -1 before the first. */
const dayIndex = (dayStarts: readonly number[], created: number): number => {
  let lo = 0;
  let hi = dayStarts.length - 1;
  if (created < dayStarts[0]) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (dayStarts[mid] <= created) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

/**
 * Buckets charges into days and sums gross volume per currency and day. With `truncated`, the oldest charge read marks
 * the coverage: charges created after it were all read, so only days starting after it have values.
 */
export const summarizeVolumeTrend = (
  charges: readonly VolumeCharge[],
  dayStarts: readonly number[],
  options: { days: TrendDays; truncated?: boolean; defaultCurrency?: string },
): VolumeTrendSummary => {
  const { days, truncated = false, defaultCurrency } = options;
  const byDay: VolumeCharge[][] = dayStarts.map(() => []);
  for (const c of charges) {
    const index = dayIndex(dayStarts, c.created);
    if (index >= 0) byDay[index].push(c);
  }
  const grossByDay = byDay.map((dayCharges, i) => summarizeVolume(dayCharges, [], dayStarts[i]).gross);
  const oldestRead = charges.reduce((min, c) => Math.min(min, c.created), Infinity);
  // Ties at the oldest instant may continue on the next page, so only days starting after it are complete.
  const covered = dayStarts.map((start) => !truncated || start > oldestRead);
  const currencies = orderCurrencies(sumByCurrency(grossByDay.flat()), defaultCurrency, "code").map(
    ({ currency }): CurrencyTrend => ({
      currency,
      daily: grossByDay.map((gross, i) =>
        covered[i] ? (gross.find((g) => g.currency === currency)?.amount ?? 0) : null,
      ),
    }),
  );
  return {
    days,
    dayStarts: [...dayStarts],
    currencies,
    truncated,
    ...(defaultCurrency ? { defaultCurrency } : {}),
  };
};

/** Reads the charges of the last `2 * days` local days (capped) and the default currency, and buckets them per day. */
export const loadVolumeTrend = async (
  client: VolumeTrendClient,
  now: Date,
  days: TrendDays,
  timeZone?: string,
): Promise<VolumeTrendSummary> => {
  const dayStarts = localDayStarts(now, 2 * days, timeZone);
  const [charges, defaultCurrency] = await Promise.all([
    listCapped<VolumeCharge>((page) => client.charges.list({ ...page, created: { gte: dayStarts[0] } }), {
      maxPages: VOLUME_TREND_MAX_PAGES,
    }),
    loadDefaultCurrency(client),
  ]);
  return summarizeVolumeTrend(charges.items, dayStarts, { days, truncated: charges.truncated, defaultCurrency });
};

const isCurrencyTrend = (value: unknown): boolean =>
  hasFields(value, { currency: "string" }) &&
  isArrayOf((d) => d === null || typeof d === "number")((value as CurrencyTrend).daily);

/** Minimal shape check for a cached {@link VolumeTrendSummary} for `days`: switching the preference never shows another. */
export const isVolumeTrendSummaryFor =
  (days: TrendDays) =>
  (value: unknown): value is VolumeTrendSummary =>
    hasFields(value, { days: "number", truncated: "boolean" }) &&
    (value as VolumeTrendSummary).days === days &&
    isArrayOf((d) => typeof d === "number")((value as VolumeTrendSummary).dayStarts) &&
    (value as VolumeTrendSummary).dayStarts.length === 2 * days &&
    isArrayOf(isCurrencyTrend)((value as VolumeTrendSummary).currencies) &&
    (value as VolumeTrendSummary).currencies.every((c) => c.daily.length === 2 * days);

// --------------------------------------------------------------------------------------------- view

/** An accessory's text and hover text. `tone` colours a change: up, down or none. */
export type TrendAccessory = { text: string; tooltip: string; tone?: "up" | "down" };

/** One chart of the card. Points and the reference line are in major units of the currency. */
export type TrendChartView = {
  id: string;
  title: string;
  points: (number | null)[];
  /** The previous period's daily average, when it was fully read. */
  referenceLine?: number;
  min?: number;
  total?: TrendAccessory;
  change?: TrendAccessory;
};

/** "+12%", "-8%", "0%": the change from `previous` to `current`, or undefined when there is nothing to compare with. */
export const formatChange = (current: number, previous: number): string | undefined => {
  if (previous <= 0) return undefined;
  const percent = Math.round(((current - previous) / previous) * 100);
  return `${percent > 0 ? "+" : ""}${percent.toLocaleString("en-US")}%`;
};

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const code = (currency: string) => currency.toUpperCase();

/**
 * The charts: one per currency for the first {@link MAX_CURRENCY_STATS}, then one "Currencies" item without a line
 * ("2 More", totals in the tooltip). The first is titled with environment, length and account ("Live · 14d · Acme
 * GmbH"), so a narrow card cuts only the account; the others lead with the currency ("USD · 14d").
 *
 * Accessories: the N days' total (compact, exact in the tooltip; "+" when an older day of it wasn't read) and the
 * change from the N days before ("+12%"), only when every one of those days was read and had volume. The dashed line is
 * the previous N days' daily average, under the same condition.
 */
export const volumeTrendCharts = (
  summary: VolumeTrendSummary,
  account: StatAccount,
  options: { locale?: string; timeZone?: string } = {},
): TrendChartView[] => {
  const { days, dayStarts } = summary;
  const { locale, timeZone } = options;
  const span = `${days}d`;
  const range = (from: number, to: number) =>
    `${formatDayMonth(dayStarts[from], locale, timeZone)} – ${formatDayMonth(dayStarts[to], locale, timeZone)}`;
  const currentRange = range(days, 2 * days - 1);
  const previousRange = range(0, days - 1);
  const totalOf = (trend: CurrencyTrend) => {
    const current = trend.daily.slice(days);
    const values = current.filter((v): v is number => v !== null);
    return { amount: sum(values), partial: values.length < current.length };
  };

  const own =
    summary.currencies.length <= MAX_CURRENCY_STATS
      ? summary.currencies
      : summary.currencies.slice(0, MAX_CURRENCY_STATS);
  const others = summary.currencies.slice(own.length);
  const orderNote = describeCurrencyOrder(
    summary.currencies.map((c) => c.currency),
    summary.defaultCurrency,
    "code",
  );

  const charts = own.map((trend, index): TrendChartView => {
    const { currency } = trend;
    const current = trend.daily.slice(days);
    const previous = trend.daily.slice(0, days);
    const total = totalOf(trend);
    const previousComplete = previous.every((v) => v !== null);
    const previousTotal = previousComplete ? sum(previous as number[]) : undefined;
    const change =
      !total.partial && previousTotal !== undefined ? formatChange(total.amount, previousTotal) : undefined;
    const average = previousTotal !== undefined ? previousTotal / days : undefined;
    const points = current.map((v) => (v === null ? null : toMajorUnits(v, currency)));
    const referenceLine = average !== undefined && average > 0 ? toMajorUnits(average, currency) : undefined;
    const plus = total.partial ? "+" : "";
    const notes = [
      total.partial ? `Days before the first gap weren't read (too many charges)` : "",
      previousTotal === undefined ? `No comparison: the previous ${days} days weren't all read` : "",
      index === 0 ? orderNote : "",
    ].filter(Boolean);
    const hasLine = points.some((v) => v !== null && v > 0) || (referenceLine ?? 0) > 0;
    return {
      id: `trend-${currency}`,
      title: index === 0 ? formatHeadlineTitle(account, span) : `${code(currency)} · ${span}`,
      points,
      ...(referenceLine !== undefined ? { referenceLine } : {}),
      ...(hasLine ? { min: 0 } : {}),
      total: {
        text: `${formatStatAmount(total.amount, currency)}${plus}`,
        tooltip: [
          `Gross volume ${currentRange}${total.partial ? " (at least)" : ""}: ${formatAmount(total.amount, currency)}${plus}`,
          ...notes,
        ].join(" · "),
      },
      ...(change !== undefined && previousTotal !== undefined
        ? {
            change: {
              text: change,
              tooltip: [
                `Change from the previous ${days} days (${previousRange}): ${formatAmount(previousTotal, currency)}`,
                `Dashed line: their daily average, ${formatAmount(Math.round(previousTotal / days), currency)}`,
              ].join(" · "),
              ...(total.amount > previousTotal ? { tone: "up" as const } : {}),
              ...(total.amount < previousTotal ? { tone: "down" as const } : {}),
            },
          }
        : {}),
    };
  });

  if (others.length > 0) {
    const anyPartial = others.some((t) => totalOf(t).partial);
    charts.push({
      id: "trend-other",
      title: `Currencies · ${span}`,
      points: [],
      total: {
        text: `${others.length} More`,
        tooltip: `Gross volume ${currentRange}${anyPartial ? " (at least)" : ""}: ${others
          .map((t) => {
            const total = totalOf(t);
            return `${formatAmount(total.amount, t.currency)}${total.partial ? "+" : ""}`;
          })
          .join(" · ")}`,
      },
    });
  }
  return charts;
};

/** What the card shows without any chart: no gross volume in the 2N days read. */
export const volumeTrendEmpty = (summary: VolumeTrendSummary, shortLabel: string) => ({
  title: "No Payments",
  subtitle: `${shortLabel} · ${summary.truncated ? "Not all days read" : `Last ${summary.days} days`}`,
});

/** Whether the summary's last day is before the day `now` is in: no refresh has succeeded since midnight. */
export const isEarlierTrend = (summary: VolumeTrendSummary, now: Date | number, timeZone?: string): boolean =>
  (summary.dayStarts.at(-1) ?? 0) < startOfLocalDay(now, timeZone);
