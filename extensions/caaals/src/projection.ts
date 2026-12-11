import type { UnitSystem, WeightProjection } from "./types";
import { formatLongDate, formatWeight, KG_PER_LB } from "./utils";

// The projection in one sentence. The words are the apps' own
// (`getProjectionSummary` in `@caaals/shared`), kept in step by hand because the
// extension cannot import that package. Change them there first.

/** Above this many kg a week the pace is faster than recommended. */
const ON_TRACK_HIGH_KG_PER_WEEK = 1.2;
const DEFAULT_REQUIRED_DIARY_DAYS = 7;
const MIN_WEIGHT_ENTRIES = 2;

function ratePerWeek(absRateKg: number, units: UnitSystem): string {
  return units === "imperial" ? `${(absRateKg / KG_PER_LB).toFixed(1)} lb/week` : `${absRateKg.toFixed(1)} kg/week`;
}

/** "surplus" for someone gaining toward a goal, "deficit" for someone losing. */
function calorieLever(projection: WeightProjection): "surplus" | "deficit" {
  return projection.currentWeightKg !== null &&
    projection.goalWeightKg !== null &&
    projection.currentWeightKg < projection.goalWeightKg
    ? "surplus"
    : "deficit";
}

export function projectionSummary(projection: WeightProjection, units: UnitSystem): string {
  const goal = projection.goalWeightKg !== null ? formatWeight(projection.goalWeightKg, units) : null;
  const eta = projection.estimatedGoalDate !== null ? formatLongDate(projection.estimatedGoalDate) : null;
  const hasCurve = (projection.projectedPoints?.length ?? 0) > 1;

  switch (projection.status) {
    case "on_track":
      if (goal !== null && eta !== null) return `At this pace, you'll reach your ${goal} goal around ${eta}.`;
      if (hasCurve) {
        return goal !== null
          ? `You're on a healthy pace toward ${goal}. At this rate it's more than two years away.`
          : "You're on a healthy, steady pace. Your goal is more than two years away.";
      }
      return "Where your weight is heading, based on your recent days.";

    case "off_track": {
      const rate = projection.projectedRatePerWeekKg;
      const absRate = rate !== null ? Math.abs(rate) : null;
      const lever = calorieLever(projection);

      if (absRate !== null && absRate > ON_TRACK_HIGH_KG_PER_WEEK) {
        return lever === "surplus"
          ? `At ${ratePerWeek(absRate, units)} you're gaining faster than recommended. A smaller surplus gives steadier, leaner progress.`
          : `At ${ratePerWeek(absRate, units)} you're losing faster than recommended. A smaller deficit protects your muscle and energy.`;
      }
      if (goal !== null && eta !== null) {
        return `You're moving steadily but slowly. At this pace you'll reach your ${goal} goal around ${eta}.`;
      }
      if (hasCurve) {
        return goal !== null
          ? `At this pace your ${goal} goal is more than two years away. A slightly bigger ${lever} would speed things up.`
          : `At this pace your goal is more than two years away. A slightly bigger ${lever} would speed things up.`;
      }
      return `Your weight has hardly changed over the last few days. A slightly bigger ${lever} would get it moving.`;
    }

    case "wrong_direction":
      return goal !== null
        ? `You've been moving away from your ${goal} goal over the last few days.`
        : "You've been moving away from your goal over the last few days.";

    case "goal_reached":
      return goal !== null ? `You've reached your ${goal} goal. Nice work.` : "You've reached your goal. Nice work.";

    case "insufficient_data": {
      if (projection.hasDiaryHistory === true) {
        const required = projection.requiredDiaryDays ?? DEFAULT_REQUIRED_DIARY_DAYS;
        const remaining = Math.max(0, required - (projection.diaryDaysInWindow ?? 0));
        const needsWeight =
          (projection.historicalPoints?.length ?? 0) < MIN_WEIGHT_ENTRIES || projection.currentWeightKg === null;
        if (remaining === 0 && needsWeight) {
          return "Welcome back. Add a weigh-in and your projection starts again from where it stopped.";
        }
        if (remaining === 1) {
          return "Welcome back. Log one more day and your projection starts again from where it stopped.";
        }
        return `Welcome back. Log ${remaining} more days and your projection starts again from where it stopped.`;
      }
      return "Log a few more days to see your timeline.";
    }
    case "no_goal_set":
      return "Set a goal weight to see your timeline.";
    case "no_body_metrics":
      return "Add your body metrics to see your timeline.";
    default:
      return "Where your weight is heading, based on your recent days.";
  }
}
