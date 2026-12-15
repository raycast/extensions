export type ContributionLevelName =
  | "NONE"
  | "FIRST_QUARTILE"
  | "SECOND_QUARTILE"
  | "THIRD_QUARTILE"
  | "FOURTH_QUARTILE";

export type ContributionDayInput = {
  date: string;
  contributionCount: number;
  contributionLevel?: ContributionLevelName | string | null;
  weekday?: number;
};

export type ContributionWeekInput = {
  contributionDays: readonly ContributionDayInput[];
};

export type ContributionTimeRange = "30d" | "90d" | "120d" | "1y";

export type NormalizedContributionDay = {
  date: string;
  count: number;
  timestamp: number;
};

export type ContributionSummary = {
  total: number;
  last30Days: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
};

export type ContributionChartPoint = {
  time: number;
  value: number;
};

export type ContributionChartData = {
  hasData: boolean;
  points: ContributionChartPoint[];
  start: number;
  end: number;
  rangeTotal: number;
  maxCount: number;
  chartMax: number;
  rangeLabel: string;
  referenceLine?: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const DAILY_WINDOW_DAYS: Record<Exclude<ContributionTimeRange, "1y">, number> = {
  "30d": 30,
  "90d": 90,
  "120d": 120,
};

function formatUtcDateKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/**
 * Flatten GitHub contribution calendar weeks into sorted daily records up to `today` (UTC).
 */
export function normalizeContributionDays(
  weeks: readonly ContributionWeekInput[],
  today: Date = new Date(),
): NormalizedContributionDay[] {
  const todayKey = formatUtcDateKey(today.getTime());
  const byDate = new Map<string, NormalizedContributionDay>();

  for (const week of weeks) {
    for (const day of week.contributionDays) {
      if (!DATE_KEY_PATTERN.test(day.date) || day.date > todayKey) {
        continue;
      }

      const timestamp = Date.parse(day.date);
      if (!Number.isFinite(timestamp)) {
        continue;
      }

      const count = Number.isFinite(day.contributionCount) && day.contributionCount > 0 ? day.contributionCount : 0;
      byDate.set(day.date, { date: day.date, count, timestamp });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Compute contribution totals, active day count, and current/longest streaks.
 */
export function summarizeContributions(
  weeks: readonly ContributionWeekInput[],
  today: Date = new Date(),
): ContributionSummary {
  const todayKey = formatUtcDateKey(today.getTime());
  const todayTime = Date.parse(todayKey);
  const days = normalizeContributionDays(weeks, today);
  const counts = new Map(days.map((day) => [day.date, day.count]));

  let total = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let streak = 0;
  let previousDate = 0;

  for (const day of days) {
    total += day.count;
    if (day.count > 0) {
      activeDays += 1;
      streak = day.timestamp - previousDate === DAY_MS ? streak + 1 : 1;
      if (streak > longestStreak) {
        longestStreak = streak;
      }
    } else {
      streak = 0;
    }
    previousDate = day.timestamp;
  }

  // Today's unfinished activity does not end a streak that continued through yesterday.
  let cursor = todayTime;
  if (!counts.get(todayKey)) {
    cursor -= DAY_MS;
  }
  let currentStreak = 0;
  while ((counts.get(formatUtcDateKey(cursor)) ?? 0) > 0) {
    currentStreak += 1;
    cursor -= DAY_MS;
  }

  const last30Start = formatUtcDateKey(todayTime - 29 * DAY_MS);
  let last30Days = 0;
  for (const day of days) {
    if (day.date >= last30Start) {
      last30Days += day.count;
    }
  }

  return {
    total,
    last30Days,
    activeDays,
    currentStreak,
    longestStreak,
  };
}

/**
 * Parse a positive numeric contribution goal from widget preferences.
 */
export function parseDailyGoal(rawGoal: string | null | undefined): number | undefined {
  const trimmed = rawGoal?.trim();
  if (!trimmed) {
    return undefined;
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }

  return Math.round(parsed);
}

/**
 * Format a compact single-line summary for clipboard actions across widget and detail views.
 */
export function formatContributionSummaryText(params: {
  login: string;
  rangeLabel: string;
  rangeTotal: number;
  totalContributions: number;
  currentStreak: number;
  longestStreak: number;
}): string {
  return `@${params.login} GitHub contributions: ${params.rangeTotal.toLocaleString("en-US")} (${params.rangeLabel}), ${params.totalContributions.toLocaleString("en-US")} (1y), ${params.currentStreak}d current streak, ${params.longestStreak}d longest streak`;
}

/**
 * Normalize an optional GitHub username preference into a viewer or user query target.
 */
export function resolveContributionTarget(
  rawUsername: string | null | undefined,
): { mode: "viewer" } | { mode: "user"; login: string } {
  const cleaned = rawUsername?.trim().replace(/^@+/, "");
  return cleaned ? { mode: "user", login: cleaned } : { mode: "viewer" };
}

/**
 * Build Widget.Charts time-series points (<= 120 points) and scale bounds for the chosen range.
 */
export function buildContributionChartData(
  weeks: readonly ContributionWeekInput[],
  options: {
    timeRange: ContributionTimeRange;
    dailyGoal?: number;
    today?: Date;
  },
): ContributionChartData {
  const today = options.today ?? new Date();
  const todayKey = formatUtcDateKey(today.getTime());
  const todayTime = Date.parse(todayKey);
  const days = normalizeContributionDays(weeks, today);

  if (days.length === 0) {
    return {
      hasData: false,
      points: [],
      start: todayTime - DAY_MS,
      end: todayTime,
      rangeTotal: 0,
      maxCount: 0,
      chartMax: Math.max(1, options.dailyGoal ?? 0),
      rangeLabel: options.timeRange,
      referenceLine: options.dailyGoal,
    };
  }

  if (options.timeRange === "1y") {
    const points: ContributionChartPoint[] = [];
    let rangeTotal = 0;
    let maxCount = 0;

    for (const week of weeks) {
      let weekTotal = 0;
      let weekStart: number | undefined;

      for (const day of week.contributionDays) {
        if (!DATE_KEY_PATTERN.test(day.date) || day.date > todayKey) {
          continue;
        }
        const timestamp = Date.parse(day.date);
        if (!Number.isFinite(timestamp)) {
          continue;
        }
        if (weekStart === undefined || timestamp < weekStart) {
          weekStart = timestamp;
        }
        const count = Number.isFinite(day.contributionCount) && day.contributionCount > 0 ? day.contributionCount : 0;
        weekTotal += count;
      }

      if (weekStart !== undefined) {
        points.push({ time: weekStart, value: weekTotal });
        rangeTotal += weekTotal;
        if (weekTotal > maxCount) {
          maxCount = weekTotal;
        }
      }
    }

    // Ensure <= 120 points and strictly ordered start < end for Widget.Charts.
    const trimmedPoints = points.slice(-120);
    const start = trimmedPoints[0]?.time ?? todayTime - DAY_MS;
    const lastTime = trimmedPoints[trimmedPoints.length - 1]?.time ?? todayTime;
    const end = lastTime > start ? lastTime : start + DAY_MS;
    const referenceLine = options.dailyGoal !== undefined ? options.dailyGoal * 7 : undefined;

    return {
      hasData: trimmedPoints.length > 0,
      points: trimmedPoints,
      start,
      end,
      rangeTotal,
      maxCount,
      chartMax: Math.max(1, maxCount, referenceLine ?? 0),
      rangeLabel: "1y",
      referenceLine,
    };
  }

  const windowDays = DAILY_WINDOW_DAYS[options.timeRange];
  const countsByDate = new Map(days.map((day) => [day.date, day.count]));
  const start = todayTime - (windowDays - 1) * DAY_MS;
  const points: ContributionChartPoint[] = [];
  let rangeTotal = 0;
  let maxCount = 0;

  for (let offset = 0; offset < windowDays; offset += 1) {
    const time = start + offset * DAY_MS;
    const dateKey = formatUtcDateKey(time);
    const value = countsByDate.get(dateKey) ?? 0;
    points.push({ time, value });
    rangeTotal += value;
    if (value > maxCount) {
      maxCount = value;
    }
  }

  return {
    hasData: true,
    points,
    start,
    end: todayTime,
    rangeTotal,
    maxCount,
    chartMax: Math.max(1, maxCount, options.dailyGoal ?? 0),
    rangeLabel: options.timeRange,
    referenceLine: options.dailyGoal,
  };
}
