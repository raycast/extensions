/**
 * Limits for widgets. A widget refreshes in the background on its own schedule, so every refresh does a bounded amount
 * of work: list endpoints are read with {@link WIDGET_PAGE_SIZE} items per request and at most
 * {@link WIDGET_MAX_PAGES} requests per list. Counts that hit the cap are shown as "300+".
 */

/** Items per list request (Stripe's maximum). */
export const WIDGET_PAGE_SIZE = 100;

/** List requests per endpoint and refresh. */
export const WIDGET_MAX_PAGES = 3;

/**
 * List requests per refresh for today's charges and refunds (Today, All Accounts) and the last 24 hours of charges
 * (Needs Attention's failed payments): 10 pages, 1,000 objects. Every succeeded charge has to be read to sum the gross
 * volume, so a lower cap would make the headline a lower bound for any shop with a few hundred sales a day. 10
 * sequential requests per list every 15 minutes stays far below Stripe's rate limit (100 read requests per second in
 * Live) and well inside a widget refresh's time budget. Above that the totals are marked "+".
 */
export const WIDGET_DAY_MAX_PAGES = 10;

/**
 * List requests per refresh for disputes. Stripe can't filter disputes by status, so open ones are found by reading
 * the newest disputes: 10 pages, 1,000 disputes. Open disputes are recent (evidence is due within weeks of creation),
 * so they are among the newest; past the cap, the card says there may be more instead of showing "All Clear".
 */
export const DISPUTE_MAX_PAGES = 10;

/**
 * Currencies with a stat of their own on Today (gross) and Balance (available). Narrow cards show four stats, so
 * two currencies leave room for the counts; a third currency or more is summed up in one "Other Currencies" stat.
 */
export const MAX_CURRENCY_STATS = 2;

/** Items a widget card shows at most. Raycast leaves out the rest, with a warning in development. */
export const WIDGET_MAX_ITEMS = 12;

/**
 * Accounts the All Accounts widget loads per refresh, at most: one stat each, after a summary stat that counts the
 * rest.
 */
export const ALL_ACCOUNTS_MAX_PROFILES = WIDGET_MAX_ITEMS - 1;

/** Failed payouts older than this are no longer "needs attention". */
export const FAILED_PAYOUT_LOOKBACK_DAYS = 30;

/** Window for the failed payments row of Needs Attention. */
export const FAILED_CHARGE_LOOKBACK_HOURS = 24;

/** A dispute due within this many hours is shown in red, otherwise orange. */
export const DISPUTE_URGENT_HOURS = 48;

const MINUTE = 60 * 1000;

/** Refresh intervals declared in package.json, in milliseconds. Data older than twice this is marked stale. */
export const WIDGET_INTERVALS = {
  today: 15 * MINUTE,
  balance: 30 * MINUTE,
  "needs-attention": 5 * MINUTE,
  "all-accounts": 15 * MINUTE,
} as const;

export type WidgetName = keyof typeof WIDGET_INTERVALS;

/** Data is stale once it is older than this many refresh intervals. */
export const STALE_AFTER_INTERVALS = 2;
