/**
 * Limits for widgets. A widget refreshes in the background on its own schedule, so every refresh does a bounded amount
 * of work: list endpoints are read with {@link WIDGET_PAGE_SIZE} items per request and at most
 * {@link WIDGET_MAX_PAGES} requests per list. Counts that hit the cap are shown as "300+".
 */

/** Items per list request (Stripe's maximum). */
export const WIDGET_PAGE_SIZE = 100;

/** List requests per endpoint and refresh. */
export const WIDGET_MAX_PAGES = 3;

/** Items a widget card shows at most. Raycast leaves out the rest, with a warning in development. */
export const WIDGET_MAX_ITEMS = 12;

/** Accounts the All Accounts widget loads per refresh, at most. One stat each; the rest are summarised. */
export const ALL_ACCOUNTS_MAX_PROFILES = WIDGET_MAX_ITEMS;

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
