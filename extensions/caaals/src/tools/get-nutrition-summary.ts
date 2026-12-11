import { getDiarySummary } from "../api";
import { dayFrom } from "../assistant";
import { calorieTarget, daysAgo, today } from "../utils";

type Input = {
  /** First day, YYYY-MM-DD in the user's timezone. Leave out for six days ago. */
  from?: string;
  /** Last day, YYYY-MM-DD. Leave out for today. At most 92 days after the first. */
  to?: string;
};

/**
 * Reads the user's eating over a range of days in Caaals: calories, protein,
 * carbs and fat for each day that has food logged, each day's calorie target,
 * and the averages over the logged days. Days with nothing logged are unknown,
 * not zero.
 */
export default async function getNutritionSummary(input: Input) {
  const to = input.to ? dayFrom(input.to) : today();
  const from = input.from ? dayFrom(input.from) : daysAgo(6);
  if (from > to) throw new Error("The first day comes after the last.");
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (span > 92) throw new Error("Ask for 92 days or fewer at a time.");

  const days = (await getDiarySummary(from, to, ["totals"])).filter((day) => day.totals.calories > 0);
  const average = (pick: (day: (typeof days)[number]) => number) =>
    days.length > 0 ? Math.round(days.reduce((sum, day) => sum + pick(day), 0) / days.length) : null;

  return {
    from,
    to,
    logged_days: days.length,
    // Today is still being eaten: its numbers are so far.
    includes_today: to >= today(),
    average_per_logged_day: {
      calories: average((day) => day.totals.calories),
      protein_g: average((day) => day.totals.protein),
      carbs_g: average((day) => day.totals.carbs),
      fat_g: average((day) => day.totals.fat),
    },
    days: days.map((day) => ({
      date: day.date,
      calories: Math.round(day.totals.calories),
      calorie_target: calorieTarget(day),
      protein_g: Math.round(day.totals.protein),
      carbs_g: Math.round(day.totals.carbs),
      fat_g: Math.round(day.totals.fat),
    })),
  };
}
