import { DATE_FORMAT_OPTIONS, DATE_LOCALE } from "@src/constants/formatting";

/**
 * Converts a Unix timestamp to a formatted date string.
 *
 * @param timestamp - Unix timestamp in seconds (Stripe format)
 * @returns Formatted date string or empty string if timestamp is null
 *
 * @example
 * ```typescript
 * convertTimestampToDate(1609459200) // "01/01/2021 00:00 GMT"
 * convertTimestampToDate(null) // ""
 * ```
 */
export const convertTimestampToDate = (timestamp: number | null): string => {
  if (!timestamp) {
    return "";
  }

  const dateFormat = new Intl.DateTimeFormat(DATE_LOCALE, DATE_FORMAT_OPTIONS);
  const milliseconds = timestamp * 1000;
  const dateObj = new Date(milliseconds);
  return dateFormat.format(dateObj);
};

export { getSubscriptionStatusColor } from "@src/utils/status-colors";
