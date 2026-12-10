import { TokenError, getTokenError } from "../api/monobank";
import {
  CLIENT_INFO_TTL,
  FRESH_RATES_TTL,
  RATES_TTL,
  WIDGET_CLIENT_INFO_MAX_AGE,
  WIDGET_STALE_AFTER,
} from "../data/constants";
import { formatSyncTime, isSyncedToday } from "../utils/budgets";
import { formatUpdatedAt } from "../utils/common";

/** The most items a widget card shows. Raycast leaves out the rest, with a warning in development. */
export const WIDGET_MAX_ITEMS = 12;

let isReloadRequested = false;

/** Call before revalidating from the Reload action, so the load that follows requests data the cache still has. */
export function requestReload() {
  isReloadRequested = true;
}

/**
 * How old the cached accounts and rates can be for the load that is starting: as old as widgets allow, since they
 * run on their own all the time, or as fresh as monobank's limits allow when the user asked to reload. Call it once
 * per load: it clears the request.
 */
export function takeWidgetMaxAge() {
  const isReload = isReloadRequested;
  isReloadRequested = false;
  return {
    clientInfo: isReload ? CLIENT_INFO_TTL : WIDGET_CLIENT_INFO_MAX_AGE,
    rates: isReload ? FRESH_RATES_TTL : RATES_TTL,
  };
}

/**
 * For `onError` of a widget's data hook, in place of its failure toast: a widget can't show one on its own, and
 * the card shows the error instead. A token problem isn't logged: the card says what to do.
 */
export function logLoadError(error: unknown) {
  if (!getTokenError(error)) console.error(error);
}

/**
 * Marks a stat or a gauge as out of date once its data is older than `WIDGET_STALE_AFTER`, saying when it was
 * loaded. `updatedAt` is unix milliseconds.
 */
export function getStaleProps(
  updatedAt: number | undefined,
  now = Date.now(),
): { isStale?: boolean; tooltip?: string } {
  if (updatedAt === undefined || now - updatedAt <= WIDGET_STALE_AFTER) return {};
  return { isStale: true, tooltip: `Data from ${formatUpdatedAt(updatedAt)}` };
}

/**
 * The same for what's counted from the stored statements, which a widget can't update itself: out of date when a
 * statement wasn't synced today, which "Sync Statements" does once a day, or misses a part of the period, e.g. of
 * an account not synced yet. The tooltip always says when the least recently synced one was updated (`syncedAt`,
 * unix milliseconds, 0 when none was: see `getGroupsFreshness`).
 */
export function getSyncProps(freshness: { syncedAt: number; isPartial: boolean }, now = new Date()) {
  const { syncedAt, isPartial } = freshness;
  const note = formatSyncTime(syncedAt, now);
  return {
    isStale: isPartial || !isSyncedToday(syncedAt, now) || undefined,
    tooltip: isPartial && syncedAt ? `Still loading · ${note}` : note[0].toUpperCase() + note.slice(1),
  };
}

/**
 * What a card without items says: what's wrong with the token, that loading failed (`failedTitle`, when there's
 * nothing cached to show instead), or `empty` when there's just nothing.
 */
export function getEmptyState(options: {
  tokenError?: TokenError;
  hasFailed: boolean;
  failedTitle: string;
  empty: { title: string; subtitle?: string };
}): { title: string; subtitle?: string } {
  const { tokenError, hasFailed, failedTitle, empty } = options;
  if (tokenError === "missing") {
    return { title: "Add Access Token", subtitle: "Add it in the extension preferences" };
  }
  if (tokenError === "invalid") {
    return { title: "Invalid Access Token", subtitle: "Check it in the extension preferences" };
  }
  if (hasFailed) return { title: failedTitle, subtitle: "Check your connection and reload" };
  return empty;
}
