export const ranges = ["Today", "Yesterday", "Last 7 Days", "Last 30 Days"] as const;
export type InsightRange = (typeof ranges)[number];

export const dimensions = {
  languages: "Languages",
  projects: "Projects",
  editors: "Editors",
  categories: "Categories",
  operating_systems: "Operating Systems",
} as const;
export type Dimension = keyof typeof dimensions;

export function dailyGoalProgress(seconds: number, hours: number) {
  return hours > 0 ? Math.min(1, Math.max(0, seconds / (hours * 3600))) : undefined;
}

export function activity(summary: WakaTime.Summary) {
  const days = summary.data
    .map(({ range, grand_total }) => ({ date: range.date, seconds: grand_total.total_seconds }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalSeconds = summary.cumulative_total.seconds;
  return {
    totalSeconds,
    dailyAverageSeconds: days.length ? totalSeconds / days.length : 0,
    activeDays: days.filter((day) => day.seconds > 0).length,
    days,
  };
}

export function breakdown(summary: WakaTime.Summary, dimension: Dimension) {
  const totals = new Map<string, number>();
  for (const day of summary.data) {
    for (const item of day[dimension] ?? []) {
      if (item.total_seconds > 0) {
        const name = item.name || "Unknown";
        totals.set(name, (totals.get(name) ?? 0) + item.total_seconds);
      }
    }
  }
  const seconds = [...totals.values()].reduce((sum, value) => sum + value, 0);
  return [...totals]
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({
      name,
      seconds: value,
      percent: (value / seconds) * 100,
    }));
}

export function compareActivity(today: WakaTime.Summary, yesterday: WakaTime.Summary) {
  const previous = Math.floor(yesterday.cumulative_total.seconds);
  const seconds = Math.floor(today.cumulative_total.seconds) - previous;
  const changes = new Map<string, number>();
  for (const item of breakdown(yesterday, "languages")) changes.set(item.name, -Math.floor(item.seconds));
  for (const item of breakdown(today, "languages"))
    changes.set(item.name, (changes.get(item.name) ?? 0) + Math.floor(item.seconds));
  const languages = Array.from(changes, ([name, seconds]) => ({ name, seconds }))
    .filter((item) => item.seconds !== 0)
    .sort((a, b) => Math.abs(b.seconds) - Math.abs(a.seconds));
  return { seconds, percent: previous > 0 ? Math.round((seconds / previous) * 100) : undefined, languages };
}
