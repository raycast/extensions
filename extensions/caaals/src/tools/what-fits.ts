import { getWhatFits } from "../api";
import { mealFrom } from "../assistant";
import { dayOffset, getDefaultMeal, today } from "../utils";

type Input = {
  /** breakfast, lunch, dinner or snack. Leave out to go by the time of day. */
  meal?: string;
  /** "today" or "tomorrow". Leave out for today. */
  day?: "today" | "tomorrow";
};

/**
 * Finds which of the user's own meals fit what is left for a meal, today or
 * tomorrow. Returns what is left for the day, the share Caaals aims at for
 * that meal, and meals and foods the user has had before that fit it. It only
 * reads. Nothing is logged or planned.
 */
export default async function whatFits(input: Input) {
  const meal = mealFrom(input.meal) ?? getDefaultMeal();
  const date = input.day === "tomorrow" ? dayOffset(1) : today();
  const fits = await getWhatFits(meal, date);
  return {
    date: fits.date,
    meal: fits.meal,
    left_for_the_day: { calories: Math.round(fits.remaining.calories), protein_g: Math.round(fits.remaining.protein) },
    aim_for_this_meal: { calories: Math.round(fits.slot.calories), protein_g: Math.round(fits.slot.protein) },
    already_planned_for_this_meal: fits.plannedForMeal.map((plan) => ({ name: plan.name, calories: plan.calories })),
    // ok, spent (nothing left), no_history (too little logged), nothing_fits, no_goal (no calorie goal set).
    state: fits.state,
    fits: fits.items.map((item) => ({
      name: item.name,
      kind: item.kind === "food" ? "food" : item.kind === "saved_meal" ? "saved meal" : "past meal",
      calories: Math.round(item.calories),
      protein_g: Math.round(item.protein),
      ...(item.kind === "food" ? {} : { foods: item.foodNames }),
      times_logged: item.timesLogged,
    })),
  };
}
