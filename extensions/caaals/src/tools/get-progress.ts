import { getPlanWeek, getProfile, getWeeklyReview, getWeightProjection, getWeightStats } from "../api";
import { projectionSummary } from "../projection";

/**
 * Reads the user's progress in Caaals: latest weigh-in, weight trend and goal, where the weight
 * is heading in Caaals's own words, on-plan days this week and the streak of
 * on-plan weeks, and last week's check-in. Weights are in kg.
 */
export default async function getProgress() {
  const [profile, stats, projection, week, review] = await Promise.all([
    getProfile(),
    getWeightStats(),
    getWeightProjection().catch(() => null),
    getPlanWeek().catch(() => null),
    getWeeklyReview().catch(() => null),
  ]);

  return {
    preferred_units: profile.unitSystem,
    goal_type: profile.goalType ?? null,
    weight: {
      // The last reading on the scale.
      latest_weigh_in_kg: stats.current,
      // The smoothed trend, which one heavy or light day barely moves. Null when there is too little to tell.
      trend_kg: projection?.currentWeightKg ?? null,
      goal_kg: stats.goal,
      change_7_days_kg: stats.change7d,
      change_30_days_kg: stats.change30d ?? null,
    },
    // Caaals's own reading of where the weight is heading. Say it as it is. Don't work out another one.
    projection: projection
      ? {
          status: projection.status,
          summary: projectionSummary(projection, profile.unitSystem),
          goal_date: projection.estimatedGoalDate,
          daily_burn_kcal: projection.tdeeKcal,
          daily_burn_is: projection.tdeeSource === "adaptive" ? "measured from their data" : "estimated from a formula",
          average_eaten_kcal: projection.avgDailyConsumedKcal,
        }
      : null,
    this_week: week?.goalSet
      ? {
          on_plan_days: week.onPlanDays,
          finished_days: week.judgedDays,
          days_for_a_good_week: week.goodWeekDays,
          on_plan_weeks_in_a_row: week.streakWeeks,
          focus: week.focus?.label ?? null,
        }
      : null,
    last_week: review?.hasData
      ? {
          from: review.weekStart,
          to: review.weekEnd,
          on_plan_days: review.onPlanDays,
          logged_days: review.loggedDays,
          average_calories: review.calories.average,
          calorie_target: review.calories.target,
          protein_goal_days: review.protein.daysMet,
          patterns: review.patterns.map((pattern) => `${pattern.title}. ${pattern.detail}`),
        }
      : null,
  };
}
