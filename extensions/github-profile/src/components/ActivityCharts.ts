import { ContributionDay, GitHubRepository } from "../api/github";
import { escapeMarkdown } from "../utils/markdown";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface MonthlyTotal {
  key: string;
  label: string;
  count: number;
}

export interface WeekdayTotal {
  label: string;
  count: number;
}

export interface ActivityBreakdown {
  months: MonthlyTotal[];
  weekdays: WeekdayTotal[];
  total: number;
}

export function summarizeActivityBreakdown(
  weeks: Array<{ contributionDays: ContributionDay[] }>,
  today = new Date(),
): ActivityBreakdown {
  const todayKey = today.toISOString().slice(0, 10);
  const firstDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
  const firstDayKey = firstDay.toISOString().slice(0, 10);
  const days = weeks
    .flatMap((week) => week.contributionDays)
    .filter((day) => day.date >= firstDayKey && day.date <= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date));

  const monthMap = new Map<string, MonthlyTotal>();
  const weekdayCounts = new Array<number>(7).fill(0);
  let total = 0;

  for (const day of days) {
    const date = new Date(`${day.date}T00:00:00Z`);
    const monthKey = day.date.slice(0, 7);
    const existing = monthMap.get(monthKey);
    if (existing) {
      existing.count += day.count;
    } else {
      monthMap.set(monthKey, {
        key: monthKey,
        label: date.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
        count: day.count,
      });
    }
    weekdayCounts[date.getUTCDay()] += day.count;
    total += day.count;
  }

  return {
    months: Array.from(monthMap.values()),
    weekdays: WEEKDAY_LABELS.map((label, index) => ({ label, count: weekdayCounts[index] })),
    total,
  };
}

export function generateActivityChartsSVG(
  weeks: Array<{ contributionDays: ContributionDay[] }>,
  appearance: string = "light",
  today = new Date(),
): string {
  const dark = appearance === "dark";
  const background = dark ? "#14181e" : "#f6f8fa";
  const surface = dark ? "#1c222b" : "#ffffff";
  const text = dark ? "#edf2f7" : "#1f2937";
  const muted = dark ? "#9ba9b9" : "#667587";
  const accent = dark ? "#2ea043" : "#2da44e";
  const accentSecondary = dark ? "#388bfd" : "#0969da";
  const track = dark ? "#252b33" : "#e8edf2";

  const width = 720;
  const height = 340;
  const { months, weekdays, total } = summarizeActivityBreakdown(weeks, today);
  const maxMonth = Math.max(1, ...months.map((m) => m.count));
  const maxWeekday = Math.max(1, ...weekdays.map((d) => d.count));

  let svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <title>GitHub activity breakdown</title>
    <rect width="${width}" height="${height}" rx="16" fill="${background}"/>
    <g font-family="-apple-system, BlinkMacSystemFont, Arial, sans-serif">`;

  // Top card: Monthly contributions
  svg += `<rect x="20" y="20" width="${width - 40}" height="172" rx="12" fill="${surface}"/>
    <text x="36" y="44" font-size="14" font-weight="600" fill="${text}">Monthly contributions</text>
    <text x="${width - 36}" y="44" text-anchor="end" font-size="11" fill="${muted}">${total.toLocaleString("en-US")} total</text>`;

  const chartLeft = 36;
  const chartWidth = width - 72;
  const chartBottom = 156;
  const chartMaxHeight = 82;
  const slotWidth = months.length ? chartWidth / months.length : chartWidth;
  const barWidth = Math.min(34, Math.max(12, slotWidth - 12));

  months.forEach((month, index) => {
    const x = chartLeft + index * slotWidth + (slotWidth - barWidth) / 2;
    const rawHeight = month.count > 0 ? Math.max(4, Math.round((month.count / maxMonth) * chartMaxHeight)) : 2;
    const y = chartBottom - rawHeight;
    const fill = month.count > 0 ? accent : track;
    svg += `<rect x="${x}" y="${y}" width="${barWidth}" height="${rawHeight}" rx="4" fill="${fill}"><title>${month.key}: ${month.count} contributions</title></rect>
      <text x="${x + barWidth / 2}" y="${y - 5}" text-anchor="middle" font-size="9" fill="${muted}">${month.count > 0 ? month.count : ""}</text>
      <text x="${x + barWidth / 2}" y="174" text-anchor="middle" font-size="10" fill="${muted}">${month.label}</text>`;
  });

  // Bottom card: Weekday distribution
  svg += `<rect x="20" y="206" width="${width - 40}" height="114" rx="12" fill="${surface}"/>
    <text x="36" y="230" font-size="14" font-weight="600" fill="${text}">Contributions by day of week</text>`;

  const wdLeft = 36;
  const wdWidth = width - 72;
  const wdSlot = wdWidth / weekdays.length;
  const wdBarWidth = Math.min(48, wdSlot - 18);
  const wdBottom = 290;
  const wdMaxHeight = 40;

  weekdays.forEach((day, index) => {
    const x = wdLeft + index * wdSlot + (wdSlot - wdBarWidth) / 2;
    const rawHeight = day.count > 0 ? Math.max(4, Math.round((day.count / maxWeekday) * wdMaxHeight)) : 2;
    const y = wdBottom - rawHeight;
    const fill = day.count > 0 ? accentSecondary : track;
    svg += `<rect x="${x}" y="${y}" width="${wdBarWidth}" height="${rawHeight}" rx="4" fill="${fill}"><title>${day.label}: ${day.count} contributions</title></rect>
      <text x="${x + wdBarWidth / 2}" y="${y - 4}" text-anchor="middle" font-size="9" fill="${muted}">${day.count > 0 ? day.count : ""}</text>
      <text x="${x + wdBarWidth / 2}" y="306" text-anchor="middle" font-size="10" fill="${muted}">${day.label}</text>`;
  });

  svg += `</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface FormatActivityChartsOptions {
  username: string;
  weeks?: Array<{ contributionDays: ContributionDay[] }>;
  repositories?: GitHubRepository[];
  appearance?: string;
  isContributionsLoading?: boolean;
  contributionsError?: Error;
  isReposLoading?: boolean;
  reposError?: Error;
}

export function formatActivityCharts({
  username,
  weeks,
  repositories,
  appearance = "light",
  isContributionsLoading = false,
  contributionsError,
  isReposLoading = false,
  reposError,
}: FormatActivityChartsOptions): string {
  const sections: string[] = [
    `## Public Activity for ${escapeMarkdown(username)}`,
    "Computed directly from GitHub's contribution calendar and recently updated public repositories.",
  ];

  if (weeks && weeks.length > 0) {
    const svgUrl = generateActivityChartsSVG(weeks, appearance);
    sections.push(`<img alt="Public Activity Charts" src="${svgUrl}" width="650" />`);
  } else if (!contributionsError) {
    sections.push(
      isContributionsLoading
        ? "### Contribution Breakdown\n\nLoading contribution calendar…"
        : "### Contribution Breakdown\n\nContribution calendar data is not available yet. Return to the main profile and press **⌘R** to refresh.",
    );
  }
  if (contributionsError) {
    sections.push(
      `### Contribution Breakdown\n\nThe contribution calendar could not be refreshed. ${contributionsError.message}`,
    );
  }

  if (repositories && repositories.length > 0) {
    const languageCounts = new Map<string, number>();
    for (const repo of repositories) {
      if (repo.language) {
        languageCounts.set(repo.language, (languageCounts.get(repo.language) ?? 0) + 1);
      }
    }
    const topLanguages = Array.from(languageCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([language, count]) => `${escapeMarkdown(language)} (${count})`);

    const repoLines = repositories.slice(0, 5).map((repo) => {
      const meta = [
        repo.language,
        `★ ${(repo.stargazers_count ?? 0).toLocaleString("en-US")}`,
        `${(repo.forks_count ?? 0).toLocaleString("en-US")} forks`,
      ]
        .filter((value): value is string => Boolean(value))
        .map(escapeMarkdown)
        .join(" · ");
      return `- [${escapeMarkdown(repo.name)}](<${repo.html_url}>) (${meta})`;
    });

    const repoSection = ["### Recent Public Repositories"];
    if (topLanguages.length > 0) {
      repoSection.push(`**Languages:** ${topLanguages.join(" · ")}`);
    }
    repoSection.push(repoLines.join("\n"));
    sections.push(repoSection.join("\n\n"));
  } else if (!reposError && isReposLoading) {
    sections.push("### Recent Public Repositories\n\nLoading repositories…");
  }
  if (reposError) {
    sections.push(`### Recent Public Repositories\n\nThe repositories could not be refreshed. ${reposError.message}`);
  }

  return sections.join("\n\n");
}
