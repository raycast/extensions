const TIME_AGO_UNITS: Record<string, string> = {
  second: "s",
  minute: "m",
  hour: "h",
  day: "d",
  week: "w",
  month: "mo",
  year: "y",
};

/**
 * Shortens a relative time for compact UI copy: "4 minutes ago" -> "4m ago",
 * "1 year ago" -> "1y ago". Values that don't match the expected format are
 * returned unchanged.
 */
export function shortenTimeAgo(timeAgo: string): string {
  const match = /^(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i.exec(timeAgo.trim());
  if (!match) {
    return timeAgo;
  }
  const [, amount, unit] = match;
  return `${amount}${TIME_AGO_UNITS[unit.toLowerCase()]} ago`;
}
