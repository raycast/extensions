export interface PublishedInfo {
  /** e.g. `Sun, 13 Dec 2026`. */
  label: string;
  /** Whole days between the rate date and today in Nepal; 0 means today's rates. */
  ageDays: number;
}

const DAY_MS = 86_400_000;

/** Rates are published on Nepal's calendar, so "today" is always computed in Asia/Kathmandu. */
const NEPAL_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const LABEL = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Nepal-time `YYYY-MM-DD` dates from today going back `count` days: `[today, yesterday, …]`. */
export function recentNepalDates(count: number): string[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => NEPAL_DATE.format(now - i * DAY_MS));
}

/** Turns a `YYYY-MM-DD` rate date into a readable label and an age relative to today in Nepal. */
export function describePublished(day: string): PublishedInfo {
  const date = Date.parse(day);
  const ageDays = Math.max(0, Math.round((Date.parse(NEPAL_DATE.format(Date.now())) - date) / DAY_MS));
  return { label: LABEL.format(date), ageDays };
}

/** `today`, `yesterday`, `3 days old`. */
export function describeAge(ageDays: number): string {
  if (ageDays === 0) return "today";
  if (ageDays === 1) return "yesterday";
  return `${ageDays} days old`;
}

/** `Rates of Fri, 11 Dec 2026 (yesterday)`: which day the rates are from, for tooltips. */
export function ratesOfLabel(published: PublishedInfo | undefined): string | undefined {
  if (!published) return undefined;
  return `Rates of ${published.label}${published.ageDays > 0 ? ` (${describeAge(published.ageDays)})` : ""}`;
}
