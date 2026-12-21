import { Color, Icon, Image } from "@raycast/api";
import type { DailySummary, DiaryEntry, Food, FoodEntry, FoodNutrition, MealType, Serving, UnitSystem } from "./types";

/** The Caaals web app, for what the extension points to rather than draws. */
export const WEB_APP_URL = "https://app.caaals.com";

// ============================================
// Meals
// ============================================

export const MEALS: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

export function getDefaultMeal(): MealType {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 15 && hour < 21) return "dinner";
  return "snack";
}

export function formatMealType(meal: MealType): string {
  return meal.charAt(0).toUpperCase() + meal.slice(1);
}

export function mealColor(meal: MealType): Color {
  switch (meal) {
    case "breakfast":
      return Color.Orange;
    case "lunch":
      return Color.Yellow;
    case "dinner":
      return Color.Blue;
    case "snack":
      return Color.Purple;
  }
}

/** A meal's mark: a dot in its colour. No pictures, as in the apps. */
export function mealIcon(meal: MealType): Image.ImageLike {
  return { source: Icon.CircleFilled, tintColor: mealColor(meal) };
}

const SLOT_TIMES: Record<MealType, [number, number]> = {
  breakfast: [8, 30],
  lunch: [12, 30],
  dinner: [19, 0],
  snack: [16, 0],
};

/**
 * The time a log for a CHOSEN day is filed at. The diary files an entry under
 * the day its time falls on in the ACCOUNT's timezone (`timeZone`), so the time
 * is now when the chosen day is the account's own today, and otherwise the
 * meal's usual time on that day there. Going by the Mac's today instead sent a
 * chosen day to the next one whenever the two clocks were on different dates,
 * which is why the timezone is not optional: a caller that does not know it
 * must not write (`loggedAtOn` in `api.ts` is the way in). It throws for a
 * timezone this machine cannot work with, rather than place the day by guess.
 */
export function loggedAtFor(meal: MealType, date: string, timeZone: string): string {
  const now = new Date();
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = SLOT_TIMES[meal];
  const guess = Date.UTC(year!, month! - 1, day!, hour, minute, 0);
  try {
    if (date === dayIn(now, timeZone)) return now.toISOString();
    const once = new Date(guess - offsetMsAt(new Date(guess), timeZone));
    return new Date(guess - offsetMsAt(once, timeZone)).toISOString();
  } catch {
    throw new Error(
      `This Mac can't work out that day in your account's timezone (${timeZone}). Log it in Caaals instead.`,
    );
  }
}

/** The calendar day (YYYY-MM-DD) that `instant` falls on in `timeZone`. */
export function dayIn(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const bag: Record<string, string> = {};
  for (const part of parts) if (part.type !== "literal") bag[part.type] = part.value;
  return `${bag.year}-${bag.month}-${bag.day}`;
}

/** How far `timeZone` is ahead of UTC at `instant`. */
function offsetMsAt(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const bag: Record<string, number> = {};
  for (const part of parts) if (part.type !== "literal") bag[part.type] = Number(part.value);
  const asUtc = Date.UTC(bag.year!, bag.month! - 1, bag.day!, bag.hour! % 24, bag.minute!, bag.second!);
  return asUtc - instant.getTime();
}

// ============================================
// Foods and numbers
// ============================================

/** The API's 0 to 1 confidence as a tag. Amber, never red, for unsure. */
export function confidenceMeta(confidence: number): { label: string; color: Color } {
  if (confidence >= 0.75) return { label: "High", color: Color.Green };
  if (confidence >= 0.45) return { label: "Medium", color: Color.Yellow };
  return { label: "Low", color: Color.Orange };
}

export function getDefaultServing(food: Food): Serving {
  if (food.servings.length > 0) {
    return food.servings[0]!;
  }
  return {
    id: "base",
    description: `${food.servingSize}${food.servingUnit}`,
    grams: food.servingSize,
    multiplier: 1,
  };
}

/** Whether an entry came with its food. See `DiaryEntry.food` for why that is asked at all. */
export function hasFood(entry: DiaryEntry): entry is FoodEntry {
  return entry.food != null;
}

export function entryServing(entry: FoodEntry): Serving {
  return entry.food.servings.find((s) => s.id === entry.servingId) ?? getDefaultServing(entry.food);
}

export function formatServingWithQuantity(serving: Serving, quantity: number): string {
  if (quantity === 1) return serving.description;
  return `${quantity} × ${serving.description}`;
}

export interface ScaledNutrition {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sodium: number | null;
}

/** Nutrition for `quantity × serving` of a food. */
export function scaleNutrition(nutrition: FoodNutrition, serving: Serving, quantity: number): ScaledNutrition {
  const m = serving.multiplier * quantity;
  const round1 = (x: number) => Math.round(x * m * 10) / 10;
  return {
    calories: Math.round(nutrition.calories * m),
    protein: round1(nutrition.protein),
    carbs: round1(nutrition.carbs),
    fat: round1(nutrition.fat),
    fiber: nutrition.fiber != null ? round1(nutrition.fiber) : null,
    sugar: nutrition.sugar != null ? round1(nutrition.sugar) : null,
    sodium: nutrition.sodium != null ? Math.round(nutrition.sodium * m) : null,
  };
}

export function formatMacros(n: { protein: number; carbs: number; fat: number }): string {
  return `P ${trim1(n.protein)}g · C ${trim1(n.carbs)}g · F ${trim1(n.fat)}g`;
}

export function formatInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function kcal(n: number): string {
  return `${formatInt(n)} kcal`;
}

function trim1(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A typed number, with a comma or a point. NaN when it is not one. */
export function parseNumber(text: string): number {
  const cleaned = text.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(cleaned) ? parseFloat(cleaned) : NaN;
}

/**
 * The calories a day is measured against: the weekly budget's target for that
 * day when the budget is on, else the daily goal. Null with no goal set.
 */
export function calorieTarget(day: DailySummary): number | null {
  return day.budget?.target ?? day.calorieTarget ?? day.goals.calories ?? null;
}

/** "743 kcal left" or "120 kcal over", against the day's target. Null with no goal. */
export function remainingLine(day: DailySummary): string | null {
  const target = calorieTarget(day);
  if (!target) return null;
  const left = Math.round(target - day.totals.calories);
  return left >= 0 ? `${kcal(left)} left` : `${kcal(-left)} over`;
}

export function sumCalories(entries: { nutrition: { calories: number } }[]): number {
  return Math.round(entries.reduce((sum, entry) => sum + entry.nutrition.calories, 0));
}

/** A meal decided on before it is eaten: one row, whatever it is made of. */
export interface PlannedMeal {
  /** One entry's id is enough to confirm or drop the whole planned meal. */
  entryId: string;
  date: string;
  meal: MealType;
  name: string;
  calories: number;
}

/** The planned meals of a day read with its plans. They count toward nothing until eaten. */
export function plannedMealsOf(day: DailySummary | null | undefined): PlannedMeal[] {
  if (!day) return [];
  const meals = new Map<string, DiaryEntry[]>();
  for (const entry of day.entries) {
    if (entry.status !== "planned") continue;
    const key = entry.mealGroupId ?? entry.id;
    meals.set(key, [...(meals.get(key) ?? []), entry]);
  }
  return [...meals.values()].map((entries) => ({
    entryId: entries[0]!.id,
    date: day.date,
    meal: entries[0]!.meal,
    name:
      entries[0]!.mealGroupName ||
      entries
        .filter(hasFood)
        .map((entry) => entry.food.name)
        .join(", ") ||
      "Planned meal",
    calories: sumCalories(entries),
  }));
}

// ============================================
// Units
// ============================================

export const KG_PER_LB = 0.45359237;
const CM_PER_INCH = 2.54;

export function kgToLb(kg: number): number {
  return Math.round((kg / KG_PER_LB) * 10) / 10;
}

export function lbToKg(lb: number): number {
  return Math.round(lb * KG_PER_LB * 10) / 10;
}

export function formatWeight(kg: number, units: UnitSystem): string {
  return units === "imperial" ? `${trim1(kgToLb(kg))} lb` : `${trim1(kg)} kg`;
}

/** A change in weight with its sign, in words: "0.4 kg down", "0.2 kg up", "no change". */
export function formatWeightChange(kg: number, units: UnitSystem): string {
  const value = units === "imperial" ? kgToLb(Math.abs(kg)) : Math.round(Math.abs(kg) * 10) / 10;
  if (value === 0) return "no change";
  return `${trim1(value)} ${units === "imperial" ? "lb" : "kg"} ${kg < 0 ? "down" : "up"}`;
}

export function formatLength(cm: number, units: UnitSystem): string {
  return units === "imperial"
    ? `${(Math.round((cm / CM_PER_INCH) * 10) / 10).toFixed(1)} in`
    : `${(Math.round(cm * 10) / 10).toFixed(1)} cm`;
}

export function lengthToCm(value: number, units: UnitSystem): number {
  return units === "imperial" ? Math.round(value * CM_PER_INCH * 10) / 10 : value;
}

// ============================================
// Days
// ============================================

export function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function today(): string {
  return formatDate(new Date());
}

/** A YYYY-MM-DD day as a Date at the start of that day on this Mac, for a date picker. */
export function dateOf(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year!, month! - 1, date!);
}

/** Whether a string is a real calendar day written YYYY-MM-DD ("2026-11-31" is not one). */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
}

/** The day `n` days from today (negative for the past). */
export function dayOffset(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return formatDate(d);
}

export function daysAgo(n: number): string {
  return dayOffset(-n);
}

/** "Today", "Yesterday", "Tomorrow", else "Mon, Dec 7". */
export function formatDay(dateStr: string): string {
  if (dateStr === today()) return "Today";
  if (dateStr === dayOffset(-1)) return "Yesterday";
  if (dateStr === dayOffset(1)) return "Tomorrow";

  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** A day inside a sentence: "today", "yesterday", else "on Mon, Dec 7". */
export function formatDayInSentence(dateStr: string): string {
  const day = formatDay(dateStr);
  return day === "Today" || day === "Yesterday" || day === "Tomorrow" ? day.toLowerCase() : `on ${day}`;
}

/** "March 14" for a date in a sentence. */
export function formatLongDate(dateStr: string): string {
  const [year, month, day] = dateStr.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    ...(year !== new Date().getFullYear() ? { year: "numeric" as const } : {}),
    timeZone: "UTC",
  }).format(date);
}

export function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "Please try again.";
}
