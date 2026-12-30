export type DailyUsageBucket = { startDate: string; tokens: number };

export function calculateRecentTokenUsage(
  buckets: DailyUsageBucket[],
  now = new Date(),
) {
  const today = formatLocalDate(now);
  const weekStart = shiftDay(today, -6);
  const recent = activityDays(buckets, now).filter(
    (day) => day.date >= weekStart,
  );
  const todayTokens = recent.find((day) => day.date === today)?.tokens ?? 0;
  const lastSevenDaysTokens = recent.reduce(
    (total, day) => total + day.tokens,
    0,
  );

  return { todayTokens, lastSevenDaysTokens };
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function activityDays(buckets: DailyUsageBucket[], now = new Date()) {
  const today = formatLocalDate(now);
  const totals = new Map<string, number>();
  for (const { startDate, tokens } of buckets) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      startDate > today ||
      !Number.isSafeInteger(tokens) ||
      tokens < 0
    )
      continue;
    const date = new Date(startDate + "T12:00:00");
    if (!Number.isFinite(date.getTime()) || formatLocalDate(date) !== startDate)
      continue;
    totals.set(startDate, (totals.get(startDate) ?? 0) + tokens);
  }
  return Array.from(totals, ([date, tokens]) => ({ date, tokens })).sort(
    (a, b) => a.date.localeCompare(b.date),
  );
}

export function shiftDay(day: string, offset: number) {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() + offset);
  return formatLocalDate(date);
}

export function chartReadings(buckets: DailyUsageBucket[], now = new Date()) {
  const today = formatLocalDate(now);
  const totals = new Map(
    activityDays(buckets, now).map((day) => [day.date, day.tokens]),
  );
  return Array.from(
    { length: 14 },
    (_, index) => totals.get(shiftDay(today, index - 13)) ?? null,
  );
}
