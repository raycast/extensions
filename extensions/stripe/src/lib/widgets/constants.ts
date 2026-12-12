import type { WidgetPeriod } from "@src/lib/widgets/time";

/**
 * Limits for widgets. A widget refreshes in the background on its own schedule, so every refresh does a bounded amount
 * of work: list endpoints are read with {@link WIDGET_PAGE_SIZE} items per request and at most
 * {@link WIDGET_MAX_PAGES} requests per list. Counts that hit the cap are shown as "300+".
 */

/**
 * Time a widget refresh may spend reading lists, in milliseconds from the start of the load. Raycast stops a refresh
 * that runs too long, and nothing is cached then, so every later refresh would fail the same way. Past this deadline
 * no further page is requested: what was read is shown as a lower bound ("+"), like a list that hit its page cap.
 */
export const WIDGET_LOAD_BUDGET_MS = 15_000;

/** The deadline (unix ms) for a load that starts now. */
export const widgetLoadDeadline = (now: number = Date.now()): number => now + WIDGET_LOAD_BUDGET_MS;

/** Items per list request (Stripe's maximum). */
export const WIDGET_PAGE_SIZE = 100;

/** List requests per endpoint and refresh. */
export const WIDGET_MAX_PAGES = 3;

/**
 * List requests per refresh for today's charges and refunds (Volume, All Accounts): 10 pages, 1,000 objects. Every succeeded charge has to be read to sum the gross
 * volume, so a lower cap would make the headline a lower bound for any shop with a few hundred sales a day. 10
 * sequential requests per list every 15 minutes stays far below Stripe's rate limit (100 read requests per second in
 * Live). Above that, or past {@link WIDGET_LOAD_BUDGET_MS}, the totals are marked "+".
 */
export const WIDGET_DAY_MAX_PAGES = 10;

/**
 * List requests per refresh for this week's charges and refunds: 20 pages, 2,000 objects (about 300 a day by Sunday).
 * Requests within a list are sequential and the two lists run side by side, so even a busy account makes about 2-6
 * requests a second, well below Stripe's read rate limit (100 per second in Live, 25 in Test) and once per 15-minute
 * refresh. Above that the totals are marked "+".
 */
export const WIDGET_WEEK_MAX_PAGES = 20;

/**
 * List requests per refresh for this month's charges and refunds: 30 pages, 3,000 objects (about 100 a day by the end
 * of the month). The same pacing as {@link WIDGET_WEEK_MAX_PAGES}. A busier account, or a slow connection that reaches
 * {@link WIDGET_LOAD_BUDGET_MS} first, sees a lower bound, marked "+", rather than a refresh that times out.
 */
export const WIDGET_MONTH_MAX_PAGES = 30;

/** Page cap per period of the Volume and All Accounts widgets. */
export const PERIOD_MAX_PAGES: Record<WidgetPeriod, number> = {
  today: WIDGET_DAY_MAX_PAGES,
  week: WIDGET_WEEK_MAX_PAGES,
  month: WIDGET_MONTH_MAX_PAGES,
};

/**
 * Currencies with a stat of their own on Volume (gross) and Balance (available). Narrow cards show four stats, so
 * two currencies leave room for the counts; a third currency or more is summed up in one "Currencies" stat ("2 More").
 */
export const MAX_CURRENCY_STATS = 2;

/** Items a widget card shows at most. Raycast leaves out the rest, with a warning in development. */
export const WIDGET_MAX_ITEMS = 12;

/**
 * Accounts the All Accounts widget loads per refresh, at most, after a summary stat that counts the rest: two stats
 * each (balance and gross volume) while they fit, else one each (balance, gross volume in its tooltip).
 */
export const ALL_ACCOUNTS_MAX_PROFILES = WIDGET_MAX_ITEMS - 1;

const MINUTE = 60 * 1000;

/** Refresh intervals declared in package.json, in milliseconds. Data older than twice this is marked stale. */
export const WIDGET_INTERVALS = {
  volume: 15 * MINUTE,
  balance: 30 * MINUTE,
  "all-accounts": 15 * MINUTE,
  "volume-trend": 30 * MINUTE,
  "recent-payments": 5 * MINUTE,
  subscriptions: 15 * MINUTE,
} as const;

export type WidgetName = keyof typeof WIDGET_INTERVALS;

/** Data is stale once it is older than this many refresh intervals. */
export const STALE_AFTER_INTERVALS = 2;
