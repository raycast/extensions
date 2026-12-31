import { Tool } from "@raycast/api";
import { getDay, getSavedMeals, loggedAtOn, logSavedMeal } from "../api";
import { dayFrom, dayView, entryView, mealFrom, namedDay } from "../assistant";
import type { SavedMeal } from "../types";
import { formatDay, formatMealType, getDefaultMeal, today } from "../utils";

type Input = {
  /** The saved meal's name, as the user has it in Caaals. */
  name: string;
  /** breakfast, lunch, dinner or snack. Leave out to go by the time of day. */
  meal?: string;
  /** The day it was eaten, YYYY-MM-DD in the user's timezone. Leave out for today. Not in the future. */
  date?: string;
};

function match(meals: SavedMeal[], name: string): SavedMeal[] {
  const wanted = name.trim().toLowerCase();
  // No name names no meal. An empty string is part of every name.
  if (wanted === "") return [];
  const exact = meals.filter((meal) => meal.name.toLowerCase() === wanted);
  return exact.length > 0 ? exact : meals.filter((meal) => meal.name.toLowerCase().includes(wanted));
}

/**
 * Logs one of the user's saved meals to their Caaals diary by name, with the
 * numbers it was saved with. Returns what was logged and the day after it.
 */
export default async function logSavedMealTool(input: Input) {
  const named = namedDay(input.date);
  const meal = mealFrom(input.meal) ?? getDefaultMeal();
  const saved = await getSavedMeals();
  const found = match(saved, input.name ?? "");
  if (found.length !== 1) {
    return {
      logged: [],
      note:
        (input.name ?? "").trim() === ""
          ? "No saved meal was named. Nothing was logged. Ask which one."
          : found.length === 0
            ? "No saved meal has that name. Nothing was logged."
            : "More than one saved meal matches. Nothing was logged. Ask which one.",
      saved_meals: (found.length === 0 ? saved : found).map((candidate) => candidate.name),
    };
  }

  // A day that was named is filed by the account's clock, not this Mac's. No
  // day means now. When that clock can't be read, nothing is logged.
  const { entries } = await logSavedMeal(found[0]!.id, { meal, loggedAt: await loggedAtOn(meal, named) });
  // The day it was filed under is the server's to say.
  const date = entries[0]?.loggedDate ?? named ?? today();
  const dayAfter = await getDay(date, { quiet: true })
    .then(dayView)
    .catch(() => null);
  return {
    logged: entries.map(entryView),
    saved_meal: found[0]!.name,
    meal,
    date,
    day_after: dayAfter,
    ...(dayAfter === null ? { note: "The meal is logged. The day couldn't be read back, so don't log it again." } : {}),
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  let day = "Today";
  let meal = formatMealType(getDefaultMeal());
  try {
    day = formatDay(dayFrom(input.date));
    meal = formatMealType(mealFrom(input.meal) ?? getDefaultMeal());
  } catch {
    // Refused when the tool runs.
  }
  return {
    message: "Log this saved meal to your Caaals diary?",
    info: [
      { name: "Saved Meal", value: input.name },
      { name: "Meal", value: meal },
      { name: "Day", value: day },
    ],
  };
};
