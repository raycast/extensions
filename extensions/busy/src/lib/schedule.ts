/** A background refresh waits this long after you last used the extension. */
const QUIET_AFTER_USE_MS = 5 * 60_000;

/**
 * True when a background refresh should not run now: you used the extension in the last
 * five minutes, and switching Busy workspace under you would get in the way.
 */
export function shouldSkipBackground(lastUsedAt: number | undefined, now: number): boolean {
  return lastUsedAt !== undefined && now - lastUsedAt < QUIET_AFTER_USE_MS;
}

/** After a first full refresh was started, the search waits this long before starting another. */
const FIRST_REFRESH_RETRY_MS = 60 * 60_000;

/**
 * True when the search should start the first full refresh: none has ever finished, and
 * none was started in the last hour (one that failed completely is not retried on every open).
 */
export function shouldStartFirstRefresh(
  everRefreshed: boolean,
  lastAttemptAt: number | undefined,
  now: number,
): boolean {
  if (everRefreshed) return false;
  return lastAttemptAt === undefined || now - lastAttemptAt >= FIRST_REFRESH_RETRY_MS;
}
