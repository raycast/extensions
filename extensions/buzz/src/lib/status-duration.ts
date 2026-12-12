/**
 * How long a status lasts, with the choices Buzz itself offers
 * (`status-duration.ts` in block/buzz-app). What is published is the moment it
 * ends, so the same status clears by itself in every Buzz client.
 */
export type StatusDuration = "hour" | "eightHours" | "today" | "week" | "never";

/**
 * In Buzz's order. Buzz also has "Custom", which the form adds for a status and
 * not for a preset: a fixed date would be over the second time it is used.
 */
export const STATUS_DURATIONS: readonly { value: StatusDuration; title: string }[] = [
  { value: "hour", title: "1 hour" },
  { value: "eightHours", title: "8 hours" },
  { value: "today", title: "Today" },
  { value: "week", title: "This week" },
  { value: "never", title: "Don't clear" },
];

export function isStatusDuration(value: unknown): value is StatusDuration {
  return STATUS_DURATIONS.some((duration) => duration.value === value);
}

export function durationTitle(duration: StatusDuration): string {
  return STATUS_DURATIONS.filter(({ value }) => value === duration)
    .map(({ title }) => title)
    .join();
}

/** Local midnight, this many days after the given day. */
function midnightAfter(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** How many days from this one to the next Monday: 7 on a Monday, 1 on a Sunday. */
function daysToMonday(date: Date): number {
  return (8 - date.getDay()) % 7 || 7;
}

/**
 * When a status set now ends, in unix seconds, or undefined when it does not.
 * Days are the calendar's rather than 24 hours each, so that "today" ends at
 * midnight on the two days a year the clocks change as well.
 */
export function expiryOf(choice: StatusDuration | Date, now: Date): number | undefined {
  const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
  if (choice instanceof Date) return seconds(choice);
  switch (choice) {
    case "hour":
      return seconds(now) + 3600;
    case "eightHours":
      return seconds(now) + 8 * 3600;
    case "today":
      return seconds(midnightAfter(now, 1));
    case "week":
      return seconds(midnightAfter(now, daysToMonday(now)));
    case "never":
      return undefined;
  }
}

/**
 * When a status ends, to follow "until": the time today, "midnight" for the end
 * of today, or the date and time. Always on the 24-hour clock, because Raycast
 * does not tell an extension which one the person uses.
 */
export function describeExpiry(expiresAt: number, now: Date): string {
  const expiry = new Date(expiresAt * 1000);
  const time = { hour: "2-digit", minute: "2-digit" } as const;
  if (expiry.getTime() === midnightAfter(now, 1).getTime()) return "midnight";
  if (expiry.toDateString() === now.toDateString()) return expiry.toLocaleTimeString("en-GB", time);
  const sameYear = expiry.getFullYear() === now.getFullYear();
  return expiry.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
    ...time,
  });
}
