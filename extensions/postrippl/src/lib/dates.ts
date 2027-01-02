const DAY_MS = 86_400_000;

/** 12 or 24-hour, as this computer is set. */
const { hour12 } = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Today", "Tomorrow", "Fri, Jan 2", with the year when it isn't this one. */
export function formatDay(date: Date, now = new Date()): string {
  const days = Math.round((startOfDay(date) - startOfDay(now)) / DAY_MS);
  if (days === 0) {
    return "Today";
  }
  if (days === 1) {
    return "Tomorrow";
  }
  if (days === -1) {
    return "Yesterday";
  }
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12 });
}

/** "Tomorrow at 9:00 AM" */
export function formatWhen(date: Date): string {
  return `${formatDay(date)} at ${formatTime(date)}`;
}

/**
 * A time an AI model wrote, as the API takes it. One without a time zone is
 * read on this computer's clock.
 */
export function toIsoTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || !value.includes(":")) {
    throw new Error(`"${value}" isn't a date and time. Use ISO 8601, for example 2027-01-10T09:00:00+01:00.`);
  }
  return date.toISOString();
}
