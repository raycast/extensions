// The shapes the Caaals API answers with. They mirror `@caaals/shared`, cut down
// to what the extension reads (the extension is outside the monorepo's
// workspace on purpose, so it cannot import that package).

export type FoodSource = "openfoodfacts" | "usda" | "edamam" | "custom" | "ai" | "internal";

export interface Serving {
  id: string;
  description: string;
  grams: number;
  multiplier: number;
}

export interface FoodNutrition {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number | null;
  sugar?: number | null;
  sodium?: number | null;
  saturatedFat?: number | null;
}

export interface Food {
  id: string;
  externalId: string;
  source: FoodSource;
  barcode?: string;
  name: string;
  brand?: string | null;
  servingSize: number;
  servingUnit: string;
  servings: Serving[];
  nutrition: FoodNutrition;
  isComplete: boolean;
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export interface DiaryEntryNutrition {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  saturatedFat?: number;
}

/**
 * Only `confirmed` entries count toward a day. `planned` is a meal decided on
 * before it is eaten: it reaches the extension only where it asks for it
 * (`getDay(date, { includePlanned: true })`).
 */
export type DiaryEntryStatus = "analyzing" | "needs_confirmation" | "confirmed" | "planned";

export interface DiaryEntry {
  id: string;
  foodId?: string | null;
  foodKey?: string | null;
  /**
   * The API sends a food with every entry today. It is still read as possibly
   * missing, because an entry being analyzed used to arrive without one, and a
   * row that can't be drawn must not take the whole list down with it.
   */
  food: Food | null;
  servingId: string;
  quantity: number;
  meal: MealType;
  loggedAt: string;
  /** The diary day the server filed the entry under. */
  loggedDate?: string;
  nutrition: DiaryEntryNutrition;
  status: DiaryEntryStatus;
  analysisText?: string | null;
  mealGroupId?: string | null;
  mealGroupName?: string | null;
}

/** An entry with its food: what every screen that names or re-logs a food works on. */
export type FoodEntry = DiaryEntry & { food: Food };

export interface NutritionNudge {
  message: string;
  remainingCalories: number;
  remainingProtein: number;
}

export interface NutritionScore {
  /** Quality, 0 to 100. Null when too little is logged to tell. */
  value: number | null;
  nudge?: NutritionNudge | null;
}

export interface UserGoals {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber?: number | null;
  sugar?: number | null;
  sodium?: number | null;
  saturatedFat?: number | null;
}

/** The weekly budget for one day. Present only while the user has it on. */
export interface WeeklyBudget {
  /** This day's calorie target: it replaces the daily goal wherever a day is measured. */
  target: number;
  dailyGoal: number;
  /** kcal saved (positive) or overspent (negative) earlier this week. */
  bank: number;
  daysLeft: number;
}

export interface DailySummary {
  date: string;
  totals: DiaryEntryNutrition;
  goals: UserGoals;
  budget?: WeeklyBudget | null;
  /** Range summaries only: the day's target while the weekly budget applies, else null. */
  calorieTarget?: number | null;
  plannedTotals?: { calories: number; protein: number } | null;
  entries: DiaryEntry[];
  score?: NutritionScore | null;
}

export type UnitSystem = "metric" | "imperial";

export interface PremiumState {
  active: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  goals: UserGoals;
  timezone: string;
  unitSystem: UnitSystem;
  goalType?: "lose" | "maintain" | "recomp" | "gain" | null;
  premium?: PremiumState;
}

export type NutritionSource = "database" | "ai_estimated" | "label_extracted";

export interface TokenBalance {
  used: number;
  limit: number;
  resetsAt: string;
}

/** The user's usual amount stood in for the model's unsure "1". */
export interface PortionPrior {
  quantity: number;
  modelQuantity: number;
  samples: number;
}

/** One food of an analysed meal. Each becomes its own diary entry. */
export interface AnalysisItem {
  food: Food;
  foodKey: string;
  quantity?: number;
  /** 0 to 1. */
  confidence: number;
  identified: boolean;
  warnings?: string[];
  nutritionSource?: NutritionSource;
  requiresConfirmation?: boolean;
  portionPrior?: PortionPrior;
}

export interface AnalysisResult {
  items: AnalysisItem[];
  confidence: number;
  /** False when nothing in it is a real food. */
  identified: boolean;
  nutritionSource?: NutritionSource;
  /** Sent back when logging, so corrections can be measured against the analysis. */
  analysisId?: string;
}

export interface AnalysisResponse {
  result: AnalysisResult;
  tokenBalance?: TokenBalance;
}

export interface BatchItemResult {
  index: number;
  status: "created" | "existing" | "failed";
  entry?: DiaryEntry;
  error?: string;
}

export interface BatchResult {
  group: { id: string; name: string | null } | null;
  items: BatchItemResult[];
}

export interface LoggedMeal {
  group: { id: string; name: string | null } | null;
  entries: DiaryEntry[];
}

export interface SavedMealItem {
  id: string;
  food: Food;
  quantity: number;
  nutrition: DiaryEntryNutrition;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: SavedMealItem[];
  totalCalories: number;
}

export interface RecentMealGroup {
  id: string;
  name: string;
  itemsCount: number;
  totalCalories: number;
  foodNames: string[];
  savedMealId?: string | null;
}

// "Your usual" and "what fits" hand back the same three kinds of thing, and
// all three are logged again the same way (`logFromHistory`).

interface HistoryItemBase {
  key: string;
  name: string;
  calories: number;
  protein: number;
  timesLogged: number;
}

export interface HistorySavedMeal extends HistoryItemBase {
  kind: "saved_meal";
  savedMealId: string;
  foodNames: string[];
}

export interface HistoryMeal extends HistoryItemBase {
  kind: "meal";
  mealGroupId: string;
  savedMealId: string | null;
  foodNames: string[];
}

export interface HistoryFood extends HistoryItemBase {
  kind: "food";
  food: Food;
  foodId: string | null;
  foodKey: string | null;
  servingId: string;
  quantity: number;
  /** The numbers it was last logged with: sent back so a corrected food logs corrected. */
  nutrition?: Partial<DiaryEntryNutrition>;
}

export type HistoryItem = HistorySavedMeal | HistoryMeal | HistoryFood;

export interface WhatFits {
  date: string;
  meal: MealType;
  /** What is left after logged and planned food. */
  remaining: { calories: number; protein: number };
  planned: { calories: number; protein: number };
  plannedForMeal: { entryId: string; name: string; calories: number }[];
  /** This meal's share of what is left. */
  slot: { calories: number; protein: number };
  items: HistoryItem[];
  state: "ok" | "spent" | "no_history" | "nothing_fits" | "no_goal";
}

export interface WeightEntry {
  id: string;
  weightKg: number;
  bodyFatPct?: number | null;
  note?: string | null;
  loggedDate: string;
  loggedAt: string;
  source?: string;
}

export interface WeightStats {
  current: number | null;
  goal: number | null;
  change7d: number | null;
  change30d?: number | null;
  ratePerWeek: number | null;
  streak: number;
  calorieAvg7d: number | null;
  bodyFatPct: number | null;
  weeklyInsight: string | null;
}

export interface WeightProjection {
  status:
    | "on_track"
    | "off_track"
    | "insufficient_data"
    | "goal_reached"
    | "wrong_direction"
    | "no_goal_set"
    | "no_body_metrics";
  currentWeightKg: number | null;
  goalWeightKg: number | null;
  tdeeKcal: number | null;
  tdeeSource?: "adaptive" | "formula" | null;
  avgDailyConsumedKcal: number | null;
  projectedRatePerWeekKg: number | null;
  requiredDiaryDays?: number;
  diaryDaysInWindow?: number | null;
  /** True when there is diary history from before the window: someone coming back, not someone new. */
  hasDiaryHistory?: boolean;
  historicalPoints: { date: string; weightKg: number }[];
  projectedPoints: { date: string; weightKg: number }[];
  estimatedGoalDate: string | null;
  weeksToGoal: number | null;
}

export type PlanDayStatus = "on_plan" | "off_plan" | "logged" | "unlogged" | "today" | "future" | "inactive";

export interface PlanDay {
  date: string;
  status: PlanDayStatus;
  calories: number | null;
  protein: number | null;
  target: number | null;
}

export interface WeeklyFocus {
  id: string;
  label: string;
}

export interface PlanWeek {
  weekStart: string;
  weekEnd: string;
  goalSet: boolean;
  days: PlanDay[];
  onPlanDays: number;
  judgedDays: number;
  goodWeekDays: number;
  streakWeeks: number;
  focus: WeeklyFocus | null;
}

export interface WeeklyReview {
  weekStart: string;
  weekEnd: string;
  hasData: boolean;
  onPlanDays: number;
  judgedDays: number;
  loggedDays: number;
  calories: { average: number | null; target: number | null; dailyGoal: number | null };
  protein: { average: number | null; goal: number | null; daysMet: number | null };
  weight: { averageKg: number; previousAverageKg: number | null; changeKg: number | null } | null;
  patterns: { id: string; title: string; detail: string }[];
  focus: WeeklyFocus | null;
}

export interface BodyMeasurement {
  id: string;
  loggedDate: string;
  waistCm: number | null;
  hipsCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
}

export type MeasurementSite = "waistCm" | "hipsCm" | "chestCm" | "armCm" | "thighCm";

export interface BodyProgress {
  goalType?: UserProfile["goalType"];
  /** Last 7 days' average weight against the same week four weeks earlier. */
  weight?: { averageKg: number; changeKg: number | null } | null;
  /** Protein goal met on the last seven finished days that can be judged. */
  protein?: { daysMet: number; days: number; goal: number } | null;
  waist: { latestCm: number; latestDate: string; changeCm: number | null; sinceDate: string | null } | null;
  bodyFat: { latestPct: number; latestDate: string; changePct: number | null; sinceDate: string | null } | null;
  lastMeasuredDate: string | null;
  measurementDue: boolean;
}

/** The running programme's card on Today, in the server's own words. */
export interface ProgrammeRow {
  title: string;
  detail: string;
  value: string;
  done: boolean;
  nudge?: {
    text: string;
    action: { label: string; target: string; meal: MealType | null; day?: "tomorrow" | null } | null;
  } | null;
}

export interface Programme {
  id: string;
  name: string;
  row: ProgrammeRow;
  lesson?: { label: string; title: string; minutes: number; read: boolean } | null;
}

export interface ProgrammeOverview {
  active: Programme | null;
}

// The coach. The extension asks for answers in words only (it does not send
// `rich`), so a turn carries text and, when the coach logged or planned
// something, the entries that Undo removes.

export interface CoachAction {
  type: "logged" | "planned" | "day_planned" | "programme_started";
  label: string;
  calories?: number;
  entries?: DiaryEntry[];
  /** One entry id per PLANNED meal among `entries`: a plan is dropped, not deleted. */
  planUnitIds?: string[];
}

export interface CoachTurn {
  id: string;
  role: "user" | "coach";
  kind: "text" | "reply" | "step_back" | "line";
  text: string | null;
  action: CoachAction | null;
  at: string | null;
  /**
   * Only on turns from a conversation held in the apps: a chart, or a change
   * the coach proposed there. The extension says one is there and never draws it.
   */
  chart?: unknown;
  proposal?: unknown;
}

export interface CoachOption {
  id: string;
  label: string;
  /** Sent back with the choice, so a card that has since changed is refused. */
  ref?: string;
}

export interface CoachSuggestion {
  kind: "meal" | "programme" | "day";
  name: string;
  detail: string | null;
  meta: string | null;
}

export interface CoachMessage {
  id: string;
  kind?: "day" | "chat";
  date: string;
  title: string;
  line: string;
  steppedBack: boolean;
  canReply: boolean;
  cardAfter?: string | null;
  suggestion: CoachSuggestion | null;
  actions: CoachOption[];
  replies: CoachOption[];
  turns?: CoachTurn[];
}

export interface CoachThread {
  id: string;
  kind: "day" | "chat";
  title: string;
  preview: string | null;
  date: string;
  lastActivityAt: string | null;
  unread: boolean;
  pinned: boolean;
}

export interface CoachThreadPage {
  threads: CoachThread[];
  pinned: CoachThread[];
  /** Where the next page starts. Null when this was the last one. */
  nextBefore: string | null;
  /** False when the coach is not part of the account (it comes with Premium). */
  available: boolean;
  /** The coach stepped back today: nothing can be said until tomorrow. */
  steppedBack: boolean;
}

export interface CoachReplyResult {
  turns: CoachTurn[];
  message: CoachMessage;
  /** This send was a repeat: these are the turns the first one produced. */
  replayed?: boolean;
}
