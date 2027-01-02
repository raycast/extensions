const DAY_START_MS = 4 * 60 * 60 * 1000;

/** Noon of the learner's day `daysAgo` days back; the day starts at 04:00 local time, as in the stats API. */
export function trainingDay(daysAgo = 0, now = new Date()): Date {
  const day = new Date(now.getTime() - DAY_START_MS);
  day.setDate(day.getDate() - daysAgo);
  day.setHours(12, 0, 0, 0);
  return day;
}

/** The local calendar date as YYYY-MM-DD, the format of the practice history. */
export function dateKey(day: Date): string {
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join(
    "-",
  );
}
