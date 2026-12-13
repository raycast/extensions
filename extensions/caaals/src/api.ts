import { getPreferenceValues, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import type {
  AnalysisItem,
  AnalysisResponse,
  AnalysisResult,
  BatchResult,
  BodyMeasurement,
  BodyProgress,
  CoachMessage,
  CoachReplyResult,
  CoachThread,
  CoachThreadPage,
  DailySummary,
  DiaryEntry,
  DiaryEntryNutrition,
  Food,
  HistoryItem,
  LoggedMeal,
  MealType,
  MeasurementSite,
  PlanWeek,
  ProgrammeOverview,
  RecentMealGroup,
  SavedMeal,
  TokenBalance,
  UserProfile,
  WeeklyReview,
  WeightEntry,
  WeightProjection,
  WeightStats,
  WhatFits,
} from "./types";
import { loggedAtFor } from "./utils";

const API_BASE_PATH = "/api/v1";

/** A request the API refused or that never reached it. `message` is ready to show. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when there was no answer at all (offline, timed out). */
    readonly status: number,
    /** The API's own code, such as `PREMIUM_REQUIRED` or `COACH_UNAVAILABLE`. */
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface FetchOptions {
  method?: string;
  body?: unknown;
  /** No toast on a refused token: for the menu bar's background refreshes. */
  quiet?: boolean;
  /** An analysis or the coach can take much longer than a read. */
  timeoutMs?: number;
}

async function apiFetch<T>(path: string, opts: FetchOptions = {}): Promise<T> {
  return (await apiSend<T>(path, opts)).body;
}

/** The same request, with the status it was answered with (201 says a row was made, 200 that one was changed). */
async function apiSend<T>(path: string, opts: FetchOptions = {}): Promise<{ body: T; status: number }> {
  const { method = "GET", body, quiet = false, timeoutMs = 20_000 } = opts;
  const prefs = getPreferenceValues<Preferences>();
  const baseUrl = prefs.apiUrl.replace(/\/+$/, "");
  const url = `${baseUrl}${API_BASE_PATH}${path}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${prefs.apiToken}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError("Caaals took too long to answer. Please try again.", 0, "TIMEOUT");
    }
    throw new ApiError("Can't reach Caaals. Check your connection and try again.", 0, "OFFLINE");
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 401) {
    if (!quiet) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Your API token isn't working",
        message: "Make a new one in Caaals under You, then Integrations.",
        primaryAction: {
          title: "Open Preferences",
          onAction: () => openExtensionPreferences(),
        },
      });
    }
    throw new ApiError("Your API token isn't working.", 401, "UNAUTHORIZED");
  }

  if (!res.ok) {
    const errorBody = (await res.json().catch(() => null)) as {
      error?: { message?: string; code?: string };
      message?: string;
    } | null;
    const message =
      res.status === 429
        ? "Too many requests just now. Please try again in a minute."
        : (errorBody?.error?.message ?? errorBody?.message ?? `Caaals answered with an error (${res.status}).`);
    throw new ApiError(message, res.status, errorBody?.error?.code ?? null);
  }

  if (res.status === 204) return { body: undefined as T, status: 204 };
  return { body: (await res.json()) as T, status: res.status };
}

const q = encodeURIComponent;

// ============================================
// AI analysis
// ============================================

/** A description, analysed into one item per food ("2 eggs, toast and a coffee" is three). */
export async function analyzeText(description: string): Promise<AnalysisResponse> {
  const response = await apiFetch<{ data: AnalysisResult; tokenBalance?: TokenBalance }>("/foods/analyze/text", {
    method: "POST",
    body: { description, split: true },
    timeoutMs: 90_000,
  });
  return { result: response.data, tokenBalance: response.tokenBalance };
}

/** A photo, analysed into one item per food on the plate. `caption` is trusted over what the model sees. */
export async function analyzeImage(
  imageBase64: string,
  mimeType: "image/jpeg" | "image/png" | "image/webp",
  caption?: string,
): Promise<AnalysisResponse> {
  const response = await apiFetch<{ data: AnalysisResult; tokenBalance?: TokenBalance }>("/foods/analyze/image", {
    method: "POST",
    body: {
      image_base64: imageBase64,
      mime_type: mimeType,
      split: true,
      ...(caption?.trim() ? { caption: caption.trim() } : {}),
    },
    timeoutMs: 120_000,
  });
  return { result: response.data, tokenBalance: response.tokenBalance };
}

// ============================================
// Diary
// ============================================

export async function getDay(
  date: string,
  opts?: { quiet?: boolean; includePlanned?: boolean },
): Promise<DailySummary> {
  const result = await apiFetch<{ data: DailySummary }>(
    `/diary?date=${q(date)}${opts?.includePlanned ? "&include_planned=1" : ""}`,
    { quiet: opts?.quiet },
  );
  return result.data;
}

/** A range of days in one request. `fields` keeps the answer to what is drawn. */
export async function getDiarySummary(
  from: string,
  to: string,
  fields?: ReadonlyArray<"totals" | "entries" | "score">,
): Promise<DailySummary[]> {
  const result = await apiFetch<{ data: DailySummary[] }>(
    `/diary/summary?from=${q(from)}&to=${q(to)}${fields?.length ? `&fields=${fields.join(",")}` : ""}`,
  );
  return result.data;
}

interface EntryWrite {
  servingId: string;
  quantity: number;
  meal: MealType;
  loggedAt: string;
  status?: "confirmed" | "planned";
  /** The numbers to store instead of recomputing them from the food. */
  nutrition?: Partial<DiaryEntryNutrition>;
}

function overrides(n?: Partial<DiaryEntryNutrition>): Record<string, number> {
  if (!n) return {};
  const body: Record<string, number> = {};
  for (const key of ["calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium"] as const) {
    const value = n[key];
    if (typeof value === "number") body[key] = value;
  }
  if (typeof n.saturatedFat === "number") body.saturated_fat = n.saturatedFat;
  return body;
}

async function createDiaryEntry(foodId: string, data: EntryWrite): Promise<DiaryEntry> {
  const result = await apiFetch<{ data: DiaryEntry }>("/diary", {
    method: "POST",
    body: {
      food_id: foodId,
      serving_id: data.servingId,
      quantity: data.quantity,
      meal: data.meal,
      logged_at: data.loggedAt,
      ...(data.status ? { status: data.status } : {}),
      ...overrides(data.nutrition),
    },
  });
  return result.data;
}

async function createDiaryFromSnapshot(food: Food, foodKey: string, data: EntryWrite): Promise<DiaryEntry> {
  const result = await apiFetch<{ data: DiaryEntry }>("/diary/from-snapshot", {
    method: "POST",
    body: {
      food,
      food_key: foodKey,
      serving_id: data.servingId,
      quantity: data.quantity,
      meal: data.meal,
      logged_at: data.loggedAt,
      ...(data.status ? { status: data.status } : {}),
      ...overrides(data.nutrition),
    },
  });
  return result.data;
}

/**
 * Log one analysed meal: an entry per food, grouped as one meal when there are
 * two or more. Each item's `clientKey` makes a retry safe: an item that already
 * landed comes back as it is instead of being logged twice.
 */
export async function logAnalysedMeal(data: {
  meal: MealType;
  loggedAt: string;
  analysisId?: string;
  /**
   * False when nobody looked at the foods before they were logged (Raycast AI
   * logging from a sentence): the apps then still mark them as not looked at.
   */
  reviewed?: boolean;
  items: {
    item: AnalysisItem;
    servingId: string;
    quantity: number;
    clientKey: string;
    /** `needs_confirmation` keeps a food out of the day's numbers until it is confirmed. */
    status?: "confirmed" | "needs_confirmation";
  }[];
}): Promise<BatchResult> {
  const result = await apiFetch<{ data: BatchResult }>("/diary/from-snapshot/batch", {
    method: "POST",
    body: {
      meal: data.meal,
      logged_at: data.loggedAt,
      ...(data.analysisId ? { ai_analysis_id: data.analysisId } : {}),
      ...(data.reviewed === false ? { reviewed: false } : {}),
      items: data.items.map(({ item, servingId, quantity, clientKey, status }) => ({
        food: item.food,
        food_key: item.foodKey,
        serving_id: servingId,
        quantity,
        client_key: clientKey,
        ...(status ? { status } : {}),
      })),
    },
  });
  return result.data;
}

export async function updateDiaryEntry(
  id: string,
  data: { servingId?: string; quantity?: number; meal?: MealType; status?: "confirmed" },
): Promise<DiaryEntry> {
  const result = await apiFetch<{ data: DiaryEntry }>(`/diary/${q(id)}`, {
    method: "PUT",
    body: {
      ...(data.servingId !== undefined ? { serving_id: data.servingId } : {}),
      ...(data.quantity !== undefined ? { quantity: data.quantity } : {}),
      ...(data.meal !== undefined ? { meal: data.meal } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
    },
  });
  return result.data;
}

export async function deleteDiaryEntry(id: string): Promise<void> {
  await apiFetch(`/diary/${q(id)}`, { method: "DELETE" });
}

/** Undo of a delete: the same entry comes back, with its meal and its photo. */
export async function restoreDiaryEntry(id: string): Promise<DiaryEntry> {
  const result = await apiFetch<{ data: DiaryEntry }>(`/diary/${q(id)}/restore`, { method: "POST" });
  return result.data;
}

/** "Ate it": a planned entry, and the planned rest of its meal, now count. */
export async function confirmPlan(id: string): Promise<DiaryEntry[]> {
  const result = await apiFetch<{ data: DiaryEntry[] }>(`/diary/${q(id)}/confirm`, { method: "POST" });
  return result.data;
}

/** Drop a planned entry and the planned rest of its meal. Never touches logged food. */
export async function removePlan(id: string): Promise<void> {
  await apiFetch(`/diary/${q(id)}/plan`, { method: "DELETE" });
}

/** Copy one meal of one day to another day. No AI call. */
export async function copyMeal(data: { fromDate: string; toDate: string; meal: MealType }): Promise<DiaryEntry[]> {
  const result = await apiFetch<{ data: DiaryEntry[] }>("/diary/copy", {
    method: "POST",
    body: { from_date: data.fromDate, to_date: data.toDate, meal: data.meal },
  });
  return result.data;
}

// ============================================
// Foods and meals from history
// ============================================

export async function getRecentFoods(): Promise<Food[]> {
  const result = await apiFetch<{ data: Food[] }>("/foods/recent");
  return result.data;
}

export async function getFavoriteFoods(): Promise<Food[]> {
  const result = await apiFetch<{ data: Food[] }>("/foods/favorites");
  return result.data;
}

/** What is usually logged for this meal (on 3 or more of the last 28 days) and is not logged yet today. */
export async function getUsual(meal: MealType, date?: string): Promise<HistoryItem[]> {
  const result = await apiFetch<{ data: HistoryItem[] }>(
    `/foods/usual?meal=${q(meal)}${date ? `&date=${q(date)}` : ""}`,
  );
  return result.data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addFavorite(food: Food): Promise<void> {
  // Database foods are keyed by UUID. AI and custom foods are keyed by their
  // food key and need the food itself in the body.
  await apiFetch(`/foods/${q(food.id)}/favorite`, {
    method: "POST",
    body: UUID_RE.test(food.id) ? undefined : { food },
  });
}

export async function removeFavorite(idOrKey: string): Promise<void> {
  await apiFetch(`/foods/${q(idOrKey)}/favorite`, { method: "DELETE" });
}

/**
 * Log a food from Recents or Favorites the way the apps do: a database food by
 * its id, an AI or custom food by carrying its snapshot.
 */
export async function logFood(food: Food, opts: EntryWrite): Promise<DiaryEntry> {
  if (food.source === "ai" || food.source === "custom" || !UUID_RE.test(food.id)) {
    return createDiaryFromSnapshot(food, food.id, opts);
  }
  return createDiaryEntry(food.id, opts);
}

export async function getSavedMeals(): Promise<SavedMeal[]> {
  const result = await apiFetch<{ data: SavedMeal[] }>("/saved-meals");
  return result.data;
}

interface MealWrite {
  meal: MealType;
  loggedAt: string;
  status?: "confirmed" | "planned";
}

const mealBody = (data: MealWrite) => ({
  meal: data.meal,
  logged_at: data.loggedAt,
  ...(data.status ? { status: data.status } : {}),
});

export async function logSavedMeal(id: string, data: MealWrite): Promise<LoggedMeal> {
  const result = await apiFetch<{ data: LoggedMeal }>(`/saved-meals/${q(id)}/log`, {
    method: "POST",
    body: mealBody(data),
  });
  return result.data;
}

/** Save foods that are already in the diary as one meal to log again. */
export async function saveMealFromEntries(entryIds: string[], name?: string): Promise<SavedMeal> {
  const result = await apiFetch<{ data: SavedMeal }>("/saved-meals", {
    method: "POST",
    body: { entry_ids: entryIds, ...(name ? { name } : {}) },
  });
  return result.data;
}

export async function getRecentMeals(): Promise<RecentMealGroup[]> {
  const result = await apiFetch<{ data: RecentMealGroup[] }>("/meal-groups/recent");
  return result.data;
}

export async function logPastMeal(id: string, data: MealWrite): Promise<LoggedMeal> {
  const result = await apiFetch<{ data: LoggedMeal }>(`/meal-groups/${q(id)}/log`, {
    method: "POST",
    body: mealBody(data),
  });
  return result.data;
}

/**
 * Log or plan something eaten before: a saved meal, a past meal, or one food at
 * the amount last used. The one write path of "your usual" and "what fits", the
 * same as the apps' own. No AI call.
 */
export async function logFromHistory(item: HistoryItem, opts: MealWrite): Promise<DiaryEntry[]> {
  if (item.kind === "saved_meal") return (await logSavedMeal(item.savedMealId, opts)).entries;
  if (item.kind === "meal") return (await logPastMeal(item.mealGroupId, opts)).entries;

  const write: EntryWrite = { ...opts, servingId: item.servingId, quantity: item.quantity, nutrition: item.nutrition };
  const isSnapshot = !item.foodId || item.food.source === "ai" || item.food.source === "custom";
  // Keep the key the food already has: a new one would split its history in two.
  return [
    isSnapshot
      ? await createDiaryFromSnapshot(item.food, item.foodKey || item.food.id, write)
      : await createDiaryEntry(item.foodId!, write),
  ];
}

/** The user's own meals that fit what is left for `meal` on `date` (today, or up to a week ahead). */
export async function getWhatFits(meal: MealType, date?: string): Promise<WhatFits> {
  const result = await apiFetch<{ data: WhatFits }>(`/plan/fits?meal=${q(meal)}${date ? `&date=${q(date)}` : ""}`);
  return result.data;
}

// ============================================
// The user, weight and measurements
// ============================================

export async function getProfile(): Promise<UserProfile> {
  const result = await apiFetch<{ data: UserProfile }>("/user/profile");
  return result.data;
}

/**
 * The account's timezone: the one the diary files a day under. It throws when
 * the profile cannot be read. Nothing stands in for it: a day placed by the
 * Mac's clock instead can land on the wrong day without anybody being told.
 */
export async function getAccountTimeZone(): Promise<string> {
  // An account that never set one is filed under UTC by the API.
  return (await getProfile()).timezone || "UTC";
}

/**
 * The time to file a log at: now when no day was chosen, otherwise the time
 * that keeps it on the chosen day by the account's clock (`loggedAtFor`). A
 * chosen day whose timezone cannot be read is refused before anything is written.
 */
export async function loggedAtOn(meal: MealType, date?: string): Promise<string> {
  if (!date) return new Date().toISOString();
  return loggedAtFor(meal, date, await getAccountTimeZone());
}

export async function getWeightStats(): Promise<WeightStats> {
  const result = await apiFetch<{ data: WeightStats }>("/weight/stats");
  return result.data;
}

/** Individual weigh-ins, newest first. */
export async function getWeightEntries(): Promise<WeightEntry[]> {
  const result = await apiFetch<{ data: WeightEntry[] }>("/weight/entries");
  return result.data;
}

export async function getWeightProjection(): Promise<WeightProjection> {
  const result = await apiFetch<{ data: WeightProjection }>("/weight/projection");
  return result.data;
}

/** A weigh-in as it was saved. `created` is false when it took the place of one already there that day. */
export interface WrittenWeight {
  entry: WeightEntry;
  created: boolean;
}

/** Log a weigh-in. A day holds one: a second one the same day replaces the first. */
export async function logWeight(data: {
  weightKg: number;
  bodyFatPct?: number | null;
  note?: string | null;
  loggedAt?: string;
}): Promise<WrittenWeight> {
  const { body, status } = await apiSend<{ data: WeightEntry; skipped?: boolean }>("/weight", {
    method: "POST",
    body: {
      weight_kg: data.weightKg,
      ...(data.bodyFatPct != null ? { body_fat_pct: data.bodyFatPct } : {}),
      ...(data.note ? { note: data.note } : {}),
      logged_at: data.loggedAt ?? new Date().toISOString(),
    },
  });
  // The API keeps the day's later weigh-in and says so. Nothing was written.
  if (body.skipped) {
    throw new ApiError("A later weigh-in is already there for that day. Nothing was changed.", 409, "SKIPPED");
  }
  return { entry: body.data, created: status === 201 };
}

export async function deleteWeight(id: string): Promise<void> {
  await apiFetch(`/weight/${q(id)}`, { method: "DELETE" });
}

/** Tape measurements, newest first. */
export async function getMeasurements(): Promise<BodyMeasurement[]> {
  const result = await apiFetch<{ data: BodyMeasurement[] }>("/measurements");
  return result.data;
}

const SITE_FIELDS: Record<MeasurementSite, string> = {
  waistCm: "waist_cm",
  hipsCm: "hips_cm",
  chestCm: "chest_cm",
  armCm: "arm_cm",
  thighCm: "thigh_cm",
};

/** A day's measurements as they were saved. `created` is false when the day already had a row. */
export interface WrittenMeasurements {
  row: BodyMeasurement;
  created: boolean;
}

/**
 * Save measurements, in cm, for today or for `loggedDate`. A second save the
 * same day adds to the first: a site that is not sent keeps its value.
 */
export async function saveMeasurements(
  values: Partial<Record<MeasurementSite, number>>,
  loggedDate?: string,
): Promise<WrittenMeasurements> {
  const body: Record<string, number | string> = {};
  for (const [site, value] of Object.entries(values) as [MeasurementSite, number | undefined][]) {
    if (value != null) body[SITE_FIELDS[site]] = value;
  }
  if (loggedDate) body.logged_date = loggedDate;
  const result = await apiSend<{ data: BodyMeasurement }>("/measurements", { method: "POST", body });
  return { row: result.body.data, created: result.status === 201 };
}

export async function deleteMeasurement(id: string): Promise<void> {
  await apiFetch(`/measurements/${q(id)}`, { method: "DELETE" });
}

// ============================================
// Progress
// ============================================

export async function getPlanWeek(opts?: { quiet?: boolean }): Promise<PlanWeek> {
  const result = await apiFetch<{ data: PlanWeek }>("/progress/week", opts);
  return result.data;
}

export async function getWeeklyReview(): Promise<WeeklyReview> {
  const result = await apiFetch<{ data: WeeklyReview }>("/progress/review");
  return result.data;
}

export async function getBodyProgress(): Promise<BodyProgress> {
  const result = await apiFetch<{ data: BodyProgress }>("/progress/body");
  return result.data;
}

export async function getProgrammes(opts?: { quiet?: boolean }): Promise<ProgrammeOverview> {
  const result = await apiFetch<{ data: ProgrammeOverview }>("/programmes", opts);
  return result.data;
}

// ============================================
// The coach
// ============================================

// The extension never sends `rich`: the server then asks the coach for words
// only, and never offers a chart, a change card or a memory note that Raycast
// could not draw.

/**
 * A page of conversations, most recent first. `before` is the `nextBefore` of
 * the page above. The pinned ones come with the first page only.
 */
export async function getCoachThreads(before?: string): Promise<CoachThreadPage> {
  const result = await apiFetch<{
    data: CoachThread[];
    meta: { pinned?: CoachThread[]; nextBefore?: string | null; available: boolean; steppedBack: boolean };
  }>(`/coach/threads${before ? `?before=${q(before)}` : ""}`);
  return {
    threads: result.data,
    pinned: result.meta.pinned ?? [],
    nextBefore: result.meta.nextBefore ?? null,
    available: result.meta.available,
    steppedBack: result.meta.steppedBack,
  };
}

export async function getCoachMessage(id: string): Promise<CoachMessage> {
  const result = await apiFetch<{ data: CoachMessage }>(`/coach/messages/${q(id)}`);
  return result.data;
}

/** A key for one message. Sent again unchanged with the same words, the server answers it once. */
export function coachSendKey(): string {
  const part = () => Math.random().toString(36).slice(2, 12);
  return `r-${Date.now().toString(36)}-${part()}${part()}`.slice(0, 40);
}

/** Start a conversation with its first message. One that could not be answered is not kept. */
export async function startCoachThread(text: string, clientKey: string): Promise<CoachReplyResult> {
  const result = await apiFetch<{ data: CoachReplyResult }>("/coach/threads", {
    method: "POST",
    body: { text, client_key: clientKey },
    timeoutMs: 120_000,
  });
  return result.data;
}

/** Say something in a conversation: the user's own words, or one of the replies the coach offered. */
export async function replyToCoach(
  id: string,
  body: { text: string; clientKey: string } | { choice: string; ref?: string },
): Promise<CoachReplyResult> {
  const result = await apiFetch<{ data: CoachReplyResult }>(`/coach/messages/${q(id)}/reply`, {
    method: "POST",
    body:
      "choice" in body
        ? { choice: body.choice, ...(body.ref ? { ref: body.ref } : {}) }
        : { text: body.text, client_key: body.clientKey },
    timeoutMs: 120_000,
  });
  return result.data;
}

/** What the coach is doing with a message still being answered: a stage id, or null. */
export async function getCoachProgress(clientKey: string): Promise<string | null> {
  const result = await apiFetch<{ data: { stage: string | null } }>(`/coach/progress/${q(clientKey)}`, {
    quiet: true,
  });
  return result.data.stage;
}
