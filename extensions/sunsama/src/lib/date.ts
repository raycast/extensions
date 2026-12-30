/** Format a Date as a local YYYY-MM-DD string (no UTC shift). */
export function toDayString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Today in the user's local timezone as YYYY-MM-DD. */
export function todayString(): string {
  return toDayString(new Date());
}

/**
 * Check a day an AI tool was given. `Date` rolls impossible dates forward
 * (2026-02-30 becomes March 2), so a day has to survive the round trip.
 */
export function parseDay(input: string): string {
  const day = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || addDays(day, 0) !== day) {
    throw new Error(`"${day}" isn't a real date. Use YYYY-MM-DD.`);
  }
  return day;
}

/** An optional day given to an AI tool; today when it is left out. */
export function dayOrToday(input?: string): string {
  return input?.trim() ? parseDay(input) : todayString();
}

/** The YYYY-MM-DD string `n` days after the given day. */
export function addDays(day: string, n: number): string {
  // No trailing Z — parsed as local midnight, so DST shifts don't move the date.
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return toDayString(d);
}

/**
 * Whether `day` falls after `reference`. Both are YYYY-MM-DD, which is
 * zero-padded and big-endian, so comparing the strings compares the dates.
 */
export function isAfterDay(day: string, reference: string): boolean {
  return day > reference;
}

/** The first Monday strictly after the given day (YYYY-MM-DD). */
export function nextMonday(day: string): string {
  const d = new Date(`${day}T00:00:00`);
  return addDays(day, (8 - d.getDay()) % 7 || 7);
}

/** "Today", "Tomorrow", "Yesterday", or a short date like "Fri, Jan 1". */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  return new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
