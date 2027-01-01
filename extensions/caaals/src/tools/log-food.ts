import { Tool } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { analyzeText, getDay, logAnalysedMeal, loggedAtOn } from "../api";
import { dayFrom, dayView, entryView, mealFrom, namedDay } from "../assistant";
import { formatDay, formatMealType, getDefaultMeal, getDefaultServing, today } from "../utils";

type Input = {
  /** What the user ate or drank, the way they said it. Keep amounts and brands. One meal per call. */
  description: string;
  /** breakfast, lunch, dinner or snack. Leave out to go by the time of day. */
  meal?: string;
  /** The day it was eaten, YYYY-MM-DD in the user's timezone. Leave out for today. Not in the future. */
  date?: string;
};

/**
 * Logs food or drink to the user's Caaals diary from a description. Caaals
 * works out the nutrition, logs each food as its own entry and returns what was
 * saved and the day after it. Nutrition from a description is an estimate.
 */
export default async function logFood(input: Input) {
  const description = input.description?.trim() ?? "";
  if (description.length < 2) throw new Error("Say what was eaten.");
  // Checked before anything is analysed: a day that is not a real one costs nothing and logs nothing.
  const named = namedDay(input.date);
  const meal = mealFrom(input.meal) ?? getDefaultMeal();
  // A day that was named is filed by the account's clock, not this Mac's. No
  // day means now. Asked before the analysis: when that clock can't be read
  // nothing is logged, and no analysis is spent on a meal that can't be filed.
  const loggedAt = await loggedAtOn(meal, named);

  const { result } = await analyzeText(description);
  const items = result.items.filter((item) => item.identified !== false);
  if (items.length === 0) {
    return {
      logged: [],
      note: "Caaals couldn't find a food or drink in that, so nothing was logged. Ask what they ate and try again with more detail.",
    };
  }

  // One key per call: a repeat of this same call cannot log the meal twice.
  const key = randomUUID();
  const batch = await logAnalysedMeal({
    meal,
    loggedAt,
    analysisId: result.analysisId,
    // Nobody looked at these before they were saved. The apps keep saying so.
    reviewed: false,
    items: items.map((item, index) => ({
      item,
      servingId: getDefaultServing(item.food).id,
      quantity: item.quantity ?? 1,
      clientKey: `${key}#${index}`,
      status: item.requiresConfirmation ? "needs_confirmation" : "confirmed",
    })),
  });

  const logged = batch.items.flatMap((written) => (written.entry ? [entryView(written.entry)] : []));
  // The day it was filed under is the server's to say.
  const date = batch.items.find((written) => written.entry)?.entry?.loggedDate ?? named ?? today();
  const notLogged = batch.items
    .filter((written) => !written.entry)
    .map((written) => ({
      food: items[written.index]?.food.name ?? "Food",
      reason: written.error ?? "Couldn't save it",
    }));
  if (logged.length === 0) throw new Error("Caaals recognized the food but couldn't save it. Nothing was logged.");

  // The log has landed. The read after it is a courtesy: when it fails, say so, and never log again.
  const dayAfter = await getDay(date, { quiet: true })
    .then(dayView)
    .catch(() => null);
  return {
    logged,
    ...(notLogged.length > 0 ? { not_logged: notLogged } : {}),
    meal,
    date,
    day_after: dayAfter,
    note: [
      logged.some((entry) => entry.status === "needs_confirmation")
        ? "Entries with status needs_confirmation don't count yet. The user confirms them in Browse Diary."
        : null,
      dayAfter === null ? "The food is logged. The day couldn't be read back, so don't log it again." : null,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  let day = "Today";
  let meal = formatMealType(getDefaultMeal());
  try {
    day = formatDay(dayFrom(input.date));
    meal = formatMealType(mealFrom(input.meal) ?? getDefaultMeal());
  } catch {
    // A day or meal that can't be read is refused when the tool runs.
  }
  return {
    message: "Log this to your Caaals diary?",
    info: [
      { name: "Food", value: input.description },
      { name: "Meal", value: meal },
      { name: "Day", value: day },
    ],
  };
};
