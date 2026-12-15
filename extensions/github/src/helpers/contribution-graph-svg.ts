import type { ContributionDayInput, ContributionSummary, ContributionWeekInput } from "./contributions";

const LEVEL_INDEX_BY_ENUM: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const PALETTE = {
  dark: {
    colors: ["#252b33", "#0e4429", "#006d32", "#26a641", "#39d353"],
    background: "#14181e",
    surface: "#1c222b",
    text: "#edf2f7",
    muted: "#9ba9b9",
  },
  light: {
    colors: ["#e8edf2", "#9be9a8", "#40c463", "#30a14e", "#216e39"],
    background: "#f6f8fa",
    surface: "#ffffff",
    text: "#1f2937",
    muted: "#667587",
  },
} as const;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getContributionLevelIndex(day: ContributionDayInput, maxCount: number): number {
  if (day.contributionLevel && day.contributionLevel in LEVEL_INDEX_BY_ENUM) {
    return LEVEL_INDEX_BY_ENUM[day.contributionLevel];
  }
  if (day.contributionCount <= 0) {
    return 0;
  }
  if (maxCount <= 1) {
    return 4;
  }
  return Math.min(4, Math.max(1, Math.ceil((day.contributionCount / maxCount) * 4)));
}

function getWeekdayRow(day: ContributionDayInput): number | null {
  if (typeof day.weekday === "number" && Number.isInteger(day.weekday) && day.weekday >= 0 && day.weekday <= 6) {
    return day.weekday;
  }
  const timestamp = Date.parse(day.date);
  return Number.isFinite(timestamp) ? new Date(timestamp).getUTCDay() : null;
}

export type ContributionSvgOptions = {
  stats: ContributionSummary;
  appearance?: string;
  totalContributions?: number;
};

/**
 * Render a 2D 52-week GitHub contribution heatmap SVG adapted from github-profile.
 */
export function buildContributionSvg(weeks: readonly ContributionWeekInput[], options: ContributionSvgOptions): string {
  const theme = options.appearance === "dark" ? PALETTE.dark : PALETTE.light;
  const width = Math.max(720, weeks.length * 12 + 74);
  const height = 270;
  const { stats } = options;
  const formatNumber = (value: number) => value.toLocaleString("en-US");
  const formatDuration = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

  let maxCount = 0;
  for (const week of weeks) {
    for (const day of week.contributionDays) {
      if (day.contributionCount > maxCount) {
        maxCount = day.contributionCount;
      }
    }
  }

  const cards = [
    ["Past year", formatNumber(options.totalContributions ?? stats.total)],
    ["Last 30 days", formatNumber(stats.last30Days)],
    ["Current streak", formatDuration(stats.currentStreak)],
    ["Longest streak", formatDuration(stats.longestStreak)],
  ] as const;
  const cardWidth = (width - 48 - 24) / 4;

  const parts: string[] = [
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">`,
    `<title>GitHub contribution activity</title>`,
    `<rect width="${width}" height="${height}" rx="16" fill="${theme.background}"/>`,
    `<g font-family="-apple-system, BlinkMacSystemFont, Arial, sans-serif">`,
    `<text x="24" y="30" font-size="16" font-weight="600" fill="${theme.text}">Contribution activity</text>`,
    `<text x="${width - 24}" y="30" text-anchor="end" font-size="12" fill="${theme.muted}">${stats.activeDays} active ${stats.activeDays === 1 ? "day" : "days"}</text>`,
  ];

  cards.forEach(([label, value], index) => {
    const x = 24 + index * (cardWidth + 8);
    parts.push(
      `<rect x="${x}" y="48" width="${cardWidth}" height="62" rx="10" fill="${theme.surface}"/>`,
      `<text x="${x + 12}" y="68" font-size="11" fill="${theme.muted}">${escapeXml(label)}</text>`,
      `<text x="${x + 12}" y="95" font-size="23" font-weight="600" fill="${theme.text}">${escapeXml(value)}</text>`,
    );
  });

  const monthLabels: Array<{ x: number; label: string }> = [];
  let previousMonth = -1;
  weeks.forEach((week, weekIndex) => {
    const firstDayEntry = week.contributionDays[0];
    if (!firstDayEntry) {
      return;
    }
    const timestamp = Date.parse(firstDayEntry.date);
    if (!Number.isFinite(timestamp)) {
      return;
    }
    const firstDay = new Date(timestamp);
    const month = firstDay.getUTCMonth();
    if (month !== previousMonth) {
      const x = Math.min(50 + weekIndex * 12, width - 48);
      // Drop a short leading month label when it would collide with the next month label.
      if (monthLabels.length && x - monthLabels[monthLabels.length - 1].x < 30) {
        monthLabels.pop();
      }
      monthLabels.push({ x, label: firstDay.toLocaleString("en-US", { month: "short", timeZone: "UTC" }) });
      previousMonth = month;
    }
  });

  for (const { x, label } of monthLabels) {
    parts.push(`<text x="${x}" y="134" font-size="10" fill="${theme.muted}">${escapeXml(label)}</text>`);
  }

  for (const [label, row] of [
    ["Mon", 1],
    ["Wed", 3],
    ["Fri", 5],
  ] as const) {
    parts.push(`<text x="24" y="${152 + row * 12}" font-size="9" fill="${theme.muted}">${label}</text>`);
  }

  weeks.forEach((week, weekIndex) => {
    for (const day of week.contributionDays) {
      const row = getWeekdayRow(day);
      if (row === null) {
        continue;
      }
      const x = 50 + weekIndex * 12;
      const y = 144 + row * 12;
      const fill = theme.colors[getContributionLevelIndex(day, maxCount)];
      const countLabel = `${day.contributionCount} ${day.contributionCount === 1 ? "contribution" : "contributions"} on ${day.date}`;
      parts.push(
        `<rect x="${x}" y="${y}" width="9" height="9" fill="${fill}" rx="2"><title>${escapeXml(countLabel)}</title></rect>`,
      );
    }
  });

  parts.push(
    `<text x="24" y="250" font-size="10" fill="${theme.muted}">GitHub contribution calendar</text>`,
    `<text x="${width - 160}" y="250" font-size="10" fill="${theme.muted}">Less</text>`,
  );
  theme.colors.forEach((color, index) => {
    parts.push(`<rect x="${width - 130 + index * 12}" y="241" width="9" height="9" rx="2" fill="${color}"/>`);
  });
  parts.push(`<text x="${width - 62}" y="250" font-size="10" fill="${theme.muted}">More</text></g></svg>`);

  return parts.join("");
}

/**
 * Generate a data URI for embedding the 2D GitHub contribution heatmap SVG in Raycast Detail markdown.
 */
export function generateContributionSVG(
  weeks: readonly ContributionWeekInput[],
  options: ContributionSvgOptions,
): string {
  const svg = buildContributionSvg(weeks, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
