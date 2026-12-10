import type Stripe from "stripe";
import { orderCurrencies, sumByCurrency, type CurrencyAmount } from "@src/lib/widgets/currency";
import { wallClock } from "@src/lib/widgets/time";

/**
 * The expected next automatic payout, for when Stripe has not created it yet. No Raycast imports here, so this module
 * is unit tested.
 *
 * Stripe creates an automatic payout only on its payout day, so until then the API has no payout object for it. The
 * Dashboard still shows "Expected <date>" with an amount; this estimates the same from the account's payout schedule,
 * its balance and its incoming (pending) balance transactions. Assumptions, documented because Stripe does not expose
 * the exact rules:
 *
 * - Payout days are calendar dates in the account's Dashboard time zone (`settings.dashboard.timezone`), or the
 *   runtime's when it is not set. Daylight saving time does not matter: dates are counted, not 24-hour steps.
 * - Payouts are initiated on business days, Monday to Friday. A scheduled day on a weekend moves to the Monday after
 *   it; `daily` means every business day. Bank holidays are not known and not skipped.
 * - `weekly`: the days in `weekly_payout_days`, else `weekly_anchor`. `monthly`: the days in `monthly_payout_days`, else
 *   `monthly_anchor`; days past the end of a shorter month (29 to 31) fall on its last day.
 * - On a payout day before {@link PAYOUT_CUTOFF_HOUR} local time, today's payout is still expected (Stripe creates it
 *   during the day, and the widget only estimates when no pending or in-transit payout exists). From then on, today's
 *   run is taken as done and the next payout day is shown.
 * - The amount is the available balance plus the net of every pending balance transaction that becomes available
 *   (`available_on`) by the start of the payout date (00:00 UTC, as Stripe stamps `available_on`). Minimum balances,
 *   reserves and holds Stripe may keep back are not known, so Stripe's amount may differ.
 */

/** Local hour from which today's payout run is taken as done. */
export const PAYOUT_CUTOFF_HOUR = 12;

/** The fields of `Stripe.Account.Settings.Payouts.Schedule` the estimate reads. */
export type PayoutScheduleSource = Pick<
  Stripe.Account.Settings.Payouts.Schedule,
  "interval" | "weekly_anchor" | "weekly_payout_days" | "monthly_anchor" | "monthly_payout_days"
>;

/** The fields of a `Stripe.BalanceTransaction` the estimate reads. */
export type PendingTransactionSource = Pick<
  Stripe.BalanceTransaction,
  "id" | "available_on" | "status" | "net" | "currency" | "created"
>;

/** A calendar date, "YYYY-MM-DD". */
export type CalendarDate = string;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Days in the month of `date` (a UTC midnight). */
const daysInMonth = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();

/** Which calendar days (UTC midnights) the schedule pays out on, before moving weekends; undefined if unknown. */
const scheduledDays = (schedule: PayoutScheduleSource): ((date: Date) => boolean) | undefined => {
  switch (schedule.interval) {
    case "daily":
      return () => true;
    case "weekly": {
      const names = schedule.weekly_payout_days?.length
        ? schedule.weekly_payout_days
        : schedule.weekly_anchor
          ? [schedule.weekly_anchor]
          : [];
      const days = new Set(names.map((name) => WEEKDAYS.indexOf(String(name).toLowerCase())).filter((d) => d >= 0));
      return days.size > 0 ? (date) => days.has(date.getUTCDay()) : undefined;
    }
    case "monthly": {
      const anchors = (
        schedule.monthly_payout_days?.length
          ? schedule.monthly_payout_days
          : schedule.monthly_anchor
            ? [schedule.monthly_anchor]
            : []
      ).filter((day) => Number.isInteger(day) && day >= 1 && day <= 31);
      return anchors.length > 0
        ? (date) => anchors.some((day) => Math.min(day, daysInMonth(date)) === date.getUTCDate())
        : undefined;
    }
    default:
      // "manual", or an interval this build doesn't know.
      return undefined;
  }
};

/** Saturday and Sunday move to the Monday after. `ms` is a UTC midnight. */
const toBusinessDay = (ms: number): number => {
  const weekday = new Date(ms).getUTCDay();
  return weekday === 6 ? ms + 2 * DAY_MS : weekday === 0 ? ms + DAY_MS : ms;
};

/**
 * The date of the next automatic payout under `schedule`, as of `now` in `timeZone` (see the module comment for the
 * rules), or undefined for manual payouts, a missing schedule or one without days.
 */
export const nextScheduledPayoutDate = (
  now: Date | number,
  schedule: PayoutScheduleSource | null | undefined,
  timeZone: string,
): CalendarDate | undefined => {
  const isScheduled = schedule ? scheduledDays(schedule) : undefined;
  if (!isScheduled) return undefined;
  const local = wallClock(typeof now === "number" ? now : now.getTime(), timeZone);
  const today = Date.UTC(local.year, local.month - 1, local.day);
  const earliest = local.hour < PAYOUT_CUTOFF_HOUR ? today : today + DAY_MS;
  // From two days back (a weekend day moved to today) to just over a year ahead: every schedule repeats within that.
  for (let offset = -2; offset <= 400; offset++) {
    const day = today + offset * DAY_MS;
    if (!isScheduled(new Date(day))) continue;
    const payoutDay = toBusinessDay(day);
    if (payoutDay >= earliest) return new Date(payoutDay).toISOString().slice(0, 10);
  }
  return undefined;
};

/** `timeZone` if the runtime knows it, else `fallback`. */
export const resolveTimeZone = (timeZone: string | null | undefined, fallback: string): string => {
  if (!timeZone) return fallback;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return fallback;
  }
};

/** Unix seconds of 00:00 UTC on `date`: pending funds that become available by then are in the payout. */
export const payoutCutoff = (date: CalendarDate): number => Date.parse(`${date}T00:00:00Z`) / 1000;

/**
 * The expected payout per currency: available balance plus the net of pending transactions available by the payout
 * date (fees and refunds are negative nets). Currencies whose sum is not positive have nothing to pay out and are left
 * out. `defaultCurrency` first, then by currency code.
 */
export const estimatePayoutAmounts = (options: {
  available: readonly CurrencyAmount[];
  transactions: readonly PendingTransactionSource[];
  date: CalendarDate;
  defaultCurrency?: string;
}): CurrencyAmount[] => {
  const cutoff = payoutCutoff(options.date);
  const incoming = options.transactions
    .filter((t) => t.status === "pending" && t.available_on <= cutoff)
    .map((t) => ({ currency: t.currency, amount: t.net }));
  const totals = sumByCurrency([...options.available, ...incoming], { keepZero: true }).filter((t) => t.amount > 0);
  return orderCurrencies(totals, options.defaultCurrency, "code").map(({ currency, amount }) => ({ currency, amount }));
};

/** "Jan 4" for a calendar date, in `locale` (default: the runtime's). */
export const formatCalendarDate = (date: CalendarDate, locale?: string): string =>
  new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(
    payoutCutoff(date) * 1000,
  );
