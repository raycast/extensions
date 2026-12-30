import { Action, ActionPanel, Detail, Icon, Keyboard, launchCommand, LaunchType } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  getBodyProgress,
  getPlanWeek,
  getProfile,
  getWeeklyReview,
  getWeightEntries,
  getWeightProjection,
  getWeightStats,
} from "./api";
import { projectionSummary } from "./projection";
import type {
  BodyProgress,
  PlanDay,
  PlanWeek,
  UnitSystem,
  UserProfile,
  WeeklyReview,
  WeightEntry,
  WeightProjection,
  WeightStats,
} from "./types";
import {
  formatDay,
  formatInt,
  formatLength,
  formatLongDate,
  formatWeight,
  formatWeightChange,
  kcal,
  WEB_APP_URL,
} from "./utils";

interface ProgressData {
  profile: UserProfile;
  stats: WeightStats;
  projection: WeightProjection | null;
  week: PlanWeek | null;
  review: WeeklyReview | null;
  body: BodyProgress | null;
  weighIns: WeightEntry[];
}

/** Where things stand: weight and where it is heading, this week, last week's check-in. */
export default function Progress() {
  const { data, isLoading, error, revalidate } = useCachedPromise(async (): Promise<ProgressData> => {
    const [profile, stats, projection, week, review, body, weighIns] = await Promise.all([
      getProfile(),
      getWeightStats(),
      // Each part stands on its own: one that cannot be read is left out, not guessed.
      getWeightProjection().catch(() => null),
      getPlanWeek().catch(() => null),
      getWeeklyReview().catch(() => null),
      getBodyProgress().catch(() => null),
      getWeightEntries().catch((): WeightEntry[] => []),
    ]);
    return { profile, stats, projection, week, review, body, weighIns };
  });

  const actions = (
    <ActionPanel>
      <Action title="Log Weight" icon={Icon.LineChart} onAction={() => launch("log-weight")} />
      <Action title="Log Measurements" icon={Icon.Ruler} onAction={() => launch("log-measurements")} />
      <Action.OpenInBrowser title="Open Trends in Caaals" url={`${WEB_APP_URL}/trend`} />
      <Action.OpenInBrowser title="Open Weekly Check-In in Caaals" url={`${WEB_APP_URL}/weekly-review`} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );

  if (!data) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={error ? `# Can't Reach Caaals\n\n${error.message}` : ""}
        actions={actions}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={progressMarkdown(data)}
      metadata={<Facts data={data} />}
      actions={actions}
    />
  );
}

function Facts({ data }: { data: ProgressData }) {
  const { stats, projection, week, profile } = data;
  const units = profile.unitSystem;
  const recomp = profile.goalType === "recomp";
  return (
    <Detail.Metadata>
      {stats.current != null && (
        <Detail.Metadata.Label title="Latest Weigh-In" text={formatWeight(stats.current, units)} />
      )}
      {/* The trend is the smoothed weight the projection starts from, not the last reading. */}
      {projection?.currentWeightKg != null && (
        <Detail.Metadata.Label title="Weight Trend" text={formatWeight(projection.currentWeightKg, units)} />
      )}
      {stats.goal != null && <Detail.Metadata.Label title="Goal" text={formatWeight(stats.goal, units)} />}
      {stats.change7d != null && (
        <Detail.Metadata.Label title="Last 7 Days" text={formatWeightChange(stats.change7d, units)} />
      )}
      {stats.change30d != null && (
        <Detail.Metadata.Label title="Last 30 Days" text={formatWeightChange(stats.change30d, units)} />
      )}
      {!recomp && projection?.estimatedGoalDate && (
        <Detail.Metadata.Label title="Goal Date" text={formatLongDate(projection.estimatedGoalDate)} />
      )}
      <Detail.Metadata.Separator />
      {projection?.tdeeKcal != null && (
        <Detail.Metadata.Label
          title={projection.tdeeSource === "adaptive" ? "Your Burn, Measured" : "Your Burn, Estimated"}
          text={`${kcal(projection.tdeeKcal)} a day`}
        />
      )}
      {projection?.avgDailyConsumedKcal != null && (
        <Detail.Metadata.Label title="You Eat, on Average" text={`${kcal(projection.avgDailyConsumedKcal)} a day`} />
      )}
      {week?.goalSet && week.streakWeeks > 0 && (
        <Detail.Metadata.Label title="On-plan Weeks in a Row" text={String(week.streakWeeks)} />
      )}
    </Detail.Metadata>
  );
}

function progressMarkdown(data: ProgressData): string {
  const { profile, stats, projection, week, review, body, weighIns } = data;
  const units = profile.unitSystem;
  const recomp = profile.goalType === "recomp";
  const parts: string[] = [];

  // A recomposition is read from the tape, not the scale: a flat scale is the plan.
  if (recomp && body?.waist) {
    parts.push(`# Waist ${formatLength(body.waist.latestCm, units)}`);
    parts.push(lengthChangeLine(body.waist.changeCm, body.waist.sinceDate, units));
  } else if (stats.current != null) {
    parts.push(`# ${formatWeight(stats.current, units)}`);
    if (stats.change7d != null) {
      parts.push(`${sentence(formatWeightChange(stats.change7d, units))} over the last 7 days.`);
    }
  } else {
    parts.push("# No weigh-ins yet", "Log your weight to see where it's heading.");
  }

  if (!recomp && projection) parts.push(projectionSummary(projection, units));

  if (week?.goalSet) {
    parts.push("## This Week", weekLine(week), weekTable(week.days));
  }

  if (review?.hasData) {
    parts.push(`## Last Week's Check-in`, reviewLines(review, units).join("\n\n"));
    if (review.patterns.length > 0) {
      parts.push(review.patterns.map((pattern) => `- **${pattern.title}**  \n  ${pattern.detail}`).join("\n"));
    }
    if (review.focus) parts.push(`Your focus this week: **${review.focus.label}**`);
  }

  const bodyLines = bodyProgressLines(body, units, recomp);
  if (bodyLines.length > 0) parts.push("## Your Body", bodyLines.join("\n\n"));

  if (weighIns.length > 0) {
    parts.push(
      "## Latest Weigh-ins",
      [
        "| Day | Weight |",
        "|---|---|",
        ...weighIns
          .slice(0, 5)
          .map((entry) => `| ${formatDay(entry.loggedDate)} | ${formatWeight(entry.weightKg, units)} |`),
      ].join("\n"),
    );
  }

  return parts.join("\n\n");
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function weekLine(week: PlanWeek): string {
  const streak =
    week.streakWeeks > 0
      ? ` You've had ${week.streakWeeks} on-plan ${week.streakWeeks === 1 ? "week" : "weeks"} in a row.`
      : "";
  if (week.judgedDays === 0) return `No finished days yet this week.${streak}`;
  return `You've been on plan ${week.onPlanDays} of ${week.judgedDays} ${week.judgedDays === 1 ? "day" : "days"} so far. ${week.goodWeekDays} on-plan days make an on-plan week.${streak}`;
}

const DAY_WORDS: Record<PlanDay["status"], string> = {
  on_plan: "On plan",
  off_plan: "Off plan",
  logged: "Logged",
  unlogged: "Not logged",
  today: "Today",
  future: "",
  inactive: "",
};

function weekTable(days: PlanDay[]): string {
  const name = (date: string) => {
    const [year, month, day] = date.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(year!, month! - 1, day!)),
    );
  };
  return [
    `| ${days.map((day) => name(day.date)).join(" | ")} |`,
    `|${days.map(() => "---").join("|")}|`,
    `| ${days.map((day) => DAY_WORDS[day.status] ?? "").join(" | ")} |`,
  ].join("\n");
}

function reviewLines(review: WeeklyReview, units: UnitSystem): string[] {
  const lines: string[] = [];
  if (review.judgedDays > 0) {
    lines.push(`You were on plan ${review.onPlanDays} of ${review.judgedDays} days.`);
  }
  const { average, target } = review.calories;
  if (average != null) {
    lines.push(
      target != null
        ? `You ate ${kcal(average)} a day on average, against a target of ${formatInt(target)}.`
        : `You ate ${kcal(average)} a day on average.`,
    );
  }
  if (review.protein.daysMet != null && review.protein.goal != null) {
    lines.push(
      `You reached your protein goal on ${review.protein.daysMet} of ${review.loggedDays} logged ${review.loggedDays === 1 ? "day" : "days"}.`,
    );
  }
  if (review.weight) {
    const change = review.weight.changeKg;
    lines.push(
      change != null
        ? `Your weight averaged ${formatWeight(review.weight.averageKg, units)}, ${formatWeightChange(change, units)} from the week before.`
        : `Your weight averaged ${formatWeight(review.weight.averageKg, units)}.`,
    );
  }
  return lines;
}

function lengthChangeLine(changeCm: number | null, since: string | null, units: UnitSystem): string {
  if (changeCm == null || !since) return "Measure again in a couple of weeks to see the change.";
  if (Math.abs(changeCm) < 0.05) return `No change since ${formatLongDate(since)}.`;
  return `${formatLength(Math.abs(changeCm), units)} ${changeCm < 0 ? "down" : "up"} since ${formatLongDate(since)}.`;
}

function bodyProgressLines(body: BodyProgress | null, units: UnitSystem, recomp: boolean): string[] {
  if (!body) return [];
  const lines: string[] = [];
  // For a recomposition the waist is already the headline.
  if (body.waist && !recomp) {
    lines.push(
      `Waist ${formatLength(body.waist.latestCm, units)}. ${lengthChangeLine(body.waist.changeCm, body.waist.sinceDate, units)}`,
    );
  }
  if (body.bodyFat) {
    const change = body.bodyFat.changePct;
    lines.push(
      change != null && body.bodyFat.sinceDate && Math.abs(change) >= 0.05
        ? `Body fat ${body.bodyFat.latestPct}%. ${Math.abs(change).toFixed(1)} points ${change < 0 ? "down" : "up"} since ${formatLongDate(body.bodyFat.sinceDate)}.`
        : `Body fat ${body.bodyFat.latestPct}%.`,
    );
  }
  if (recomp && body.weight) {
    lines.push(
      body.weight.changeKg != null
        ? `Weight ${formatWeight(body.weight.averageKg, units)}, ${formatWeightChange(body.weight.changeKg, units)} in four weeks.`
        : `Weight ${formatWeight(body.weight.averageKg, units)}.`,
    );
  }
  if (recomp && body.protein) {
    lines.push(`You reached your protein goal on ${body.protein.daysMet} of the last ${body.protein.days} days.`);
  }
  if ((body.waist || recomp) && body.measurementDue) lines.push("It's time to measure again.");
  return lines;
}

async function launch(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch {
    // The command may be switched off.
  }
}
