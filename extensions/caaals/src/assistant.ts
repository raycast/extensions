// What the Raycast AI tools hand back: a day, an entry or a weigh-in cut down to
// what an assistant should read. No snapshots, no signed links.

import type { DailySummary, DiaryEntry, MealType } from "./types";
import {
  calorieTarget,
  entryServing,
  formatServingWithQuantity,
  hasFood,
  isDay,
  MEALS,
  plannedMealsOf,
  today,
} from "./utils";

export function entryView(entry: DiaryEntry) {
  return {
    id: entry.id,
    // An entry that came without its food is named by what was typed, and its amount is not known.
    food: hasFood(entry)
      ? entry.food.brand
        ? `${entry.food.name} (${entry.food.brand})`
        : entry.food.name
      : (entry.analysisText ?? null),
    meal: entry.meal,
    amount: hasFood(entry) ? formatServingWithQuantity(entryServing(entry), entry.quantity) : null,
    calories: Math.round(entry.nutrition.calories),
    protein_g: entry.nutrition.protein,
    carbs_g: entry.nutrition.carbs,
    fat_g: entry.nutrition.fat,
    // Only "confirmed" counts toward the day.
    status: entry.status,
  };
}

/** A day as the diary has it. Planned meals are listed apart: they count toward nothing until eaten. */
export function dayView(day: DailySummary) {
  const target = calorieTarget(day);
  const eaten = Math.round(day.totals.calories);
  return {
    date: day.date,
    eaten: {
      calories: eaten,
      protein_g: day.totals.protein,
      carbs_g: day.totals.carbs,
      fat_g: day.totals.fat,
      fiber_g: day.totals.fiber,
    },
    // The day's own target: the weekly budget's when it is on, else the daily goal.
    calorie_target: target,
    calories_left: target != null ? Math.round(target - eaten) : null,
    protein_goal_g: day.goals.protein,
    protein_left_g: day.goals.protein != null ? Math.max(0, Math.round(day.goals.protein - day.totals.protein)) : null,
    // Quality, 0 to 100: what the food was like. Null when too little is logged to tell.
    quality: day.score?.value ?? null,
    entries: day.entries.filter((entry) => entry.status !== "planned").map(entryView),
    planned: plannedMealsOf(day).map((plan) => ({ meal: plan.meal, name: plan.name, calories: plan.calories })),
  };
}

/**
 * A YYYY-MM-DD day from a tool's input. Undefined when left out, so a write
 * can tell "now" from a day that was named. Throws on anything that is not a
 * real calendar day: "2026-11-31" would otherwise roll over to December 1 and
 * the food would be saved on a day nobody asked for.
 */
export function namedDay(input: string | undefined, opts: { allowFuture?: boolean } = {}): string | undefined {
  const text = input?.trim();
  if (!text) return undefined;
  if (!isDay(text)) throw new Error("Give the day as YYYY-MM-DD, and make it a real date.");
  if (!opts.allowFuture && text > today()) throw new Error("That day is in the future.");
  return text;
}

/** The same, with today for a day that was left out: for reading a day. */
export function dayFrom(input: string | undefined, opts: { allowFuture?: boolean } = {}): string {
  return namedDay(input, opts) ?? today();
}

export function mealFrom(input: string | undefined): MealType | undefined {
  const text = input?.trim().toLowerCase();
  if (!text) return undefined;
  if (!(MEALS as string[]).includes(text)) throw new Error("The meal is one of breakfast, lunch, dinner or snack.");
  return text as MealType;
}
