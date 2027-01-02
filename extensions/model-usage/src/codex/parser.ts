import type {
  CodexAdditionalRateLimit,
  CodexError,
  CodexRateLimitWindow,
  CodexTokenHistory,
  CodexUsage,
} from "./types.ts";

/** Pure readers for the ChatGPT backend's Codex responses. Nothing here makes a request. */

export type CodexResetCredits = NonNullable<CodexUsage["resetCredits"]>;

type JsonObject = Record<string, unknown>;

/** A window as sent, once its numbers have been checked. */
type WireWindow = { usedPercent: number; lengthSeconds: number; resetAfterSeconds?: number; resetAtEpoch?: number };

const DAY_MS = 86_400_000;
/** A lone window up to a day long is the five-hour window; a longer one is the weekly window. */
const LONGEST_SESSION_SECONDS = 86_400;

const PLAN_LABELS: Record<string, string> = {
  free: "Free",
  plus: "Plus",
  pro: "Pro 20x",
  prolite: "Pro 5x",
  team: "Team",
  business: "Business",
  enterprise: "Enterprise",
  edu: "Edu",
};

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function trimmed(value: unknown): string | null {
  const text = typeof value === "string" ? value.trim() : "";
  return text || null;
}

/** Epoch seconds become milliseconds; values that already look like milliseconds pass through. */
function epochMs(value: number): number {
  return value < 1e10 ? value * 1000 : value;
}

function parseError(message: string): { usage: null; error: CodexError } {
  return { usage: null, error: { type: "parse_error", message } };
}

/** A window with a finite used percentage and a positive length; anything else is null. */
function readWindow(value: unknown): WireWindow | null {
  const raw = asObject(value);
  const usedPercent = finite(raw?.used_percent);
  const lengthSeconds = finite(raw?.limit_window_seconds);
  if (usedPercent === undefined || lengthSeconds === undefined || lengthSeconds <= 0) return null;
  return {
    usedPercent,
    lengthSeconds,
    resetAfterSeconds: finite(raw?.reset_after_seconds),
    resetAtEpoch: finite(raw?.reset_at),
  };
}

/** The absolute `reset_at` wins; then `reset_after_seconds` from now; otherwise the reset time is unknown. */
function resetTime(window: WireWindow, now: number): number | undefined {
  if (window.resetAtEpoch !== undefined) return epochMs(window.resetAtEpoch);
  if (window.resetAfterSeconds !== undefined) return now + Math.floor(Math.max(0, window.resetAfterSeconds)) * 1000;
  return undefined;
}

function toRateLimitWindow(window: WireWindow, now: number = Date.now()): CodexRateLimitWindow {
  const resetsAt = resetTime(window, now);
  return {
    percentageRemaining: Math.min(100, Math.max(0, 100 - window.usedPercent)),
    resetsInSeconds: resetsAt === undefined ? undefined : Math.max(0, Math.floor((resetsAt - now) / 1000)),
    resetsAt,
    limitWindowSeconds: window.lengthSeconds,
  };
}

/**
 * Which of the main windows is the session and which the week. Two windows split by length (the
 * shorter is the session); a single one is classed by its own length.
 */
function splitMainWindows(
  first: WireWindow | null,
  second: WireWindow | null,
): { session: WireWindow | null; week: WireWindow | null } {
  if (first && second) {
    const firstIsShorter = first.lengthSeconds <= second.lengthSeconds;
    return {
      session: firstIsShorter ? first : second,
      week: first.lengthSeconds > second.lengthSeconds ? first : second,
    };
  }
  const only = first ?? second;
  if (!only) return { session: null, week: null };
  return only.lengthSeconds <= LONGEST_SESSION_SECONDS ? { session: only, week: null } : { session: null, week: only };
}

function planLabel(planType: unknown): string {
  const plan = trimmed(planType);
  if (!plan) return "Unknown";
  return PLAN_LABELS[plan.toLowerCase()] ?? plan;
}

/** Named extra limits (e.g. one model's own quota); malformed entries are skipped, not fatal. */
function readAdditionalLimits(value: unknown): CodexAdditionalRateLimit[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): CodexAdditionalRateLimit[] => {
    const entry = asObject(item);
    const name = trimmed(entry?.limit_name);
    const limits = asObject(entry?.rate_limit);
    const windows = [limits?.primary_window, limits?.secondary_window]
      .map(readWindow)
      .filter((window): window is WireWindow => window !== null)
      .map((window) => toRateLimitWindow(window));
    if (!name || windows.length === 0) return [];
    const feature = trimmed(entry?.metered_feature);
    return [feature ? { name, meteredFeature: feature, windows } : { name, windows }];
  });
}

function readCredits(value: unknown): CodexUsage["credits"] {
  const credits = asObject(value);
  const balance = credits?.balance;
  return {
    hasCredits: credits?.has_credits === true,
    unlimited: credits?.unlimited === true,
    balance: (typeof balance === "string" || typeof balance === "number") && balance ? String(balance) : "0",
  };
}

/** The `wham/usage` body as usage. It must carry at least one valid main window. */
export function parseCodexApiResponse(data: unknown): { usage: CodexUsage | null; error: CodexError | null } {
  const body = asObject(data);
  if (!body) return parseError("Codex returned usage in an unexpected format.");

  const main = asObject(body.rate_limit);
  const { session, week } = splitMainWindows(readWindow(main?.primary_window), readWindow(main?.secondary_window));
  if (!session && !week) return parseError("Codex returned no limits.");

  const review = readWindow(asObject(body.code_review_rate_limit)?.primary_window);
  const usage: CodexUsage = {
    account: planLabel(body.plan_type),
    fiveHourLimit: session ? toRateLimitWindow(session) : undefined,
    weeklyLimit: week ? toRateLimitWindow(week) : undefined,
    additionalRateLimits: readAdditionalLimits(body.additional_rate_limits),
    credits: readCredits(body.credits),
    resetCredits: parseCodexResetCredits(body.rate_limit_reset_credits) ?? undefined,
  };
  if (review) usage.codeReviewLimit = toRateLimitWindow(review);
  return { usage, error: null };
}

function creditExpiry(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? epochMs(value) : null;
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Limit resets from the reset-credits endpoint or the usage body's `rate_limit_reset_credits`: the
 * available count plus the expiry of each available credit still in the future, soonest first.
 * Null when the count is missing or invalid.
 */
export function parseCodexResetCredits(data: unknown, now: number = Date.now()): CodexResetCredits | null {
  const body = asObject(data);
  const count = finite(body?.available_count);
  if (count === undefined || count < 0) return null;

  const credits = Array.isArray(body?.credits) ? body.credits : [];
  const expiries: number[] = [];
  for (const item of credits) {
    const credit = asObject(item);
    const usable = credit !== null && (credit.status === undefined || credit.status === "available");
    const expiry = usable ? creditExpiry(credit.expires_at) : null;
    if (expiry !== null && expiry > now && Number.isFinite(new Date(expiry).getTime())) expiries.push(expiry);
  }
  expiries.sort((a, b) => a - b);
  return { availableCount: Math.floor(count), expiresAtList: expiries.map((ms) => new Date(ms).toISOString()) };
}

/**
 * Combines this refresh's count (from the usage body) with the hourly reset list. The hourly list
 * fills in a missing count, and lends its expiries only while its count matches, so an hour-old
 * list never stands in for a reset spent or granted since.
 */
export function mergeCodexResetCredits(
  live: CodexResetCredits | undefined,
  hourly: CodexResetCredits | undefined,
): CodexResetCredits | undefined {
  const count = live?.availableCount ?? hourly?.availableCount ?? null;
  if (count === null) return undefined;
  if (count <= 0) return { availableCount: 0, expiresAtList: [] };
  const expiresAtList = hourly?.availableCount === count ? hourly.expiresAtList : (live?.expiresAtList ?? []);
  return { availableCount: count, expiresAtList };
}

/** YYYY-MM-DD in UTC. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The first UTC day of the 30-day window ending on `now`'s day. */
export function firstHistoryDay(now: Date): string {
  return utcDay(new Date(now.getTime() - 29 * DAY_MS));
}

/**
 * A daily-usage report's `totals.text_total_tokens`, summed per UTC day into today, yesterday and
 * the last 30 days (today included). Days outside that range are ignored; a record without a token
 * total counts as zero. Null when the report or any record is malformed.
 */
export function parseCodexTokenHistory(data: unknown, now: Date = new Date()): CodexTokenHistory | null {
  const records = asObject(data)?.data;
  if (!Array.isArray(records)) return null;

  const today = utcDay(now);
  const yesterday = utcDay(new Date(now.getTime() - DAY_MS));
  const oldest = firstHistoryDay(now);
  const daily: Record<string, number> = {};

  for (const item of records) {
    const record = asObject(item);
    const date = typeof record?.date === "string" && record.date.length >= 10 ? record.date.slice(0, 10) : null;
    const totals = asObject(record?.totals);
    if (!date || !totals) return null;
    if (date >= oldest && date <= today) daily[date] = (daily[date] ?? 0) + (finite(totals.text_total_tokens) ?? 0);
  }

  const total = Object.values(daily).reduce((sum, tokens) => sum + tokens, 0);
  return { day: today, today: daily[today] ?? 0, yesterday: daily[yesterday] ?? 0, last30Days: total, daily };
}

/** The `user_id` of `wham/settings/user`, trimmed. */
export function parseCodexUserId(data: unknown): string | null {
  return trimmed(asObject(data)?.user_id);
}

/** The `display_name` of a ChatGPT profile, trimmed. */
export function parseCodexDisplayName(data: unknown): string | null {
  return trimmed(asObject(data)?.display_name);
}
