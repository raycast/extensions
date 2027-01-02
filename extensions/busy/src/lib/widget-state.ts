/** What the Today's Bookings widget shows. */
export type WidgetKind = "login" | "loginExpired" | "empty" | "ready";

/**
 * No login → ask for one. A login Busy refused (remembered from a background run) →
 * ask to log in again, also when older bookings exist. Then bookings, if any.
 */
export function widgetKind(opts: { hasLogin: boolean; authError?: string; hasBookings: boolean }): WidgetKind {
  if (!opts.hasLogin) return "login";
  if (opts.authError) return "loginExpired";
  return opts.hasBookings ? "ready" : "empty";
}
