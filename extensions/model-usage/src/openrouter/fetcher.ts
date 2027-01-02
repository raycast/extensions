import { httpFetch, type HttpFetchError } from "../agents/http.ts";
import type { OpenRouterError, OpenRouterKeySpend, OpenRouterLimitReset, OpenRouterUsage } from "./types.ts";

/*
 * Two endpoints describe a key. `/key` works for every key and gives its own cap and spend; `/credits` gives
 * the account's purchased balance but only answers management keys. `/key` is read first, and `/credits`
 * only when the key may be able to read it.
 */

const API_BASE = "https://openrouter.ai/api/v1";
const KEY_URL = `${API_BASE}/key`;
const CREDITS_URL = `${API_BASE}/credits`;

const REJECTED_KEY = "OpenRouter rejected the API key. Update it in extension settings.";
const UNEXPECTED = {
  body: "OpenRouter returned usage in an unexpected format.",
  noCredits: "OpenRouter returned no credit data.",
  credits: "OpenRouter returned credits in an unexpected format.",
  noKey: "OpenRouter returned no data for this API key.",
  keyLimit: "OpenRouter returned the key's limit in an unexpected format.",
} as const;

const RESET_PERIODS: readonly OpenRouterLimitReset[] = ["daily", "weekly", "monthly"];

type OpenRouterResult = { usage: OpenRouterUsage | null; error: OpenRouterError | null };
type Fields = Record<string, unknown>;
type KeyKind = "management" | "standard" | "unknown";
/** What `/key` says, with the per-period spend kept apart so it can be left out. */
type KeyReading = { usage: OpenRouterUsage; spend?: OpenRouterKeySpend } | { error: OpenRouterError };

const ok = (usage: OpenRouterUsage): OpenRouterResult => ({ usage, error: null });
const fail = (error: OpenRouterError): OpenRouterResult => ({ usage: null, error });
const malformed = (message: string): OpenRouterError => ({ type: "parse_error", message });
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;

/** A finite number, or undefined for anything else. */
function amount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** A cap that may be absent: null when it is, undefined when it's there but not a number. */
function optionalCap(value: unknown): number | null | undefined {
  return value === null || value === undefined ? null : amount(value);
}

/** The `data` object OpenRouter wraps every answer in, or why there isn't one. */
function unwrap(body: unknown, missing: string): { fields: Fields } | { error: OpenRouterError } {
  if (!isFields(body)) return { error: malformed(UNEXPECTED.body) };
  return isFields(body.data) ? { fields: body.data } : { error: malformed(missing) };
}

/** All three periods, or nothing: a partial set would read as a zero for the missing one. */
function periodSpend(fields: Fields): OpenRouterKeySpend | undefined {
  const [daily, weekly, monthly] = RESET_PERIODS.map((period) => amount(fields[`usage_${period}`]));
  if (daily === undefined || weekly === undefined || monthly === undefined) return undefined;
  return { daily: Math.max(0, daily), weekly: Math.max(0, weekly), monthly: Math.max(0, monthly) };
}

function resetPeriod(value: unknown): OpenRouterLimitReset | undefined {
  return RESET_PERIODS.find((period) => period === value);
}

function readKey(body: unknown): KeyReading {
  const unwrapped = unwrap(body, UNEXPECTED.noKey);
  if ("error" in unwrapped) return unwrapped;
  const { fields } = unwrapped;
  const spent = amount(fields.usage);
  const cap = optionalCap(fields.limit);
  const left = optionalCap(fields.limit_remaining);
  if (spent === undefined || cap === undefined || left === undefined) return { error: malformed(UNEXPECTED.keyLimit) };

  const limitReset = resetPeriod(fields.limit_reset);
  const periodUsed = limitReset ? amount(fields[`usage_${limitReset}`]) : spent;
  const remainder = left ?? (cap === null || periodUsed === undefined ? null : cap - periodUsed);
  const usage: OpenRouterUsage = {
    source: "key",
    totalCredits: cap,
    totalUsage: spent,
    remaining: remainder === null ? null : Math.max(0, remainder),
    label: typeof fields.label === "string" && fields.label !== "" ? fields.label : undefined,
    isFreeTier: typeof fields.is_free_tier === "boolean" ? fields.is_free_tier : undefined,
    ...(limitReset && { limitReset }),
  };
  return { usage, spend: periodSpend(fields) };
}

/**
 * When a key's spending cap next resets, as an ISO string. OpenRouter resets at midnight UTC, weekly
 * caps on Monday and monthly caps on the 1st. Worked out when shown, so a cached result never shows a past reset.
 */
export function getOpenRouterLimitResetTime(period: OpenRouterLimitReset, now: number = Date.now()): string {
  const today = new Date(now);
  const [year, month, date] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()];
  if (period === "monthly") return new Date(Date.UTC(year, month + 1, 1)).toISOString();
  // Days to the next Monday: getUTCDay counts from Sunday (0), and a Monday waits a whole week.
  const days = period === "weekly" ? 7 - ((today.getUTCDay() + 6) % 7) : 1;
  return new Date(Date.UTC(year, month, date + days)).toISOString();
}

/**
 * What `/key` says about the key: a management (provisioning) key reads the account's credits, a standard
 * key only its own cap. "unknown" when the response carries neither flag.
 */
export function getOpenRouterKeyKind(body: unknown): KeyKind {
  const data = isFields(body) ? body.data : undefined;
  if (!isFields(data)) return "unknown";
  const flags = [data.is_management_key, data.is_provisioning_key];
  if (flags.some((flag) => flag === true)) return "management";
  return flags.some((flag) => typeof flag === "boolean") ? "standard" : "unknown";
}

/** Account-wide ledger from `/credits` — only readable with a provisioning (management) key. */
export function parseOpenRouterCredits(body: unknown): OpenRouterResult {
  const unwrapped = unwrap(body, UNEXPECTED.noCredits);
  if ("error" in unwrapped) return fail(unwrapped.error);
  const bought = amount(unwrapped.fields.total_credits);
  const spent = amount(unwrapped.fields.total_usage);
  if (bought === undefined || spent === undefined) return fail(malformed(UNEXPECTED.credits));
  // Spending past the purchased credits doesn't leave a negative balance to show.
  return ok({ source: "account", totalCredits: bought, totalUsage: spent, remaining: Math.max(0, bought - spent) });
}

/** Key-scoped spending cap from `/key` — the fallback for a regular inference key. */
export function parseOpenRouterKey(body: unknown): OpenRouterResult {
  const reading = readKey(body);
  if ("error" in reading) return fail(reading.error);
  return ok(reading.spend ? { ...reading.usage, spend: reading.spend } : reading.usage);
}

/** A 401, or a 403 that isn't a rate limit: the only failures worth trying the other endpoint for. */
function isRefusal(error: HttpFetchError): boolean {
  return error.type === "unauthorized";
}

/**
 * `/credits` failed after `/key` worked. A key without a kind flag that `/credits` refuses is an inference
 * key, so its own cap is the answer. A management key scoped to one workspace is refused the account's
 * credits (403): show the key without a balance, and without spend, since it can't run inference.
 */
function afterCreditsFailed(kind: KeyKind, keyBody: unknown, error: HttpFetchError, status?: number): OpenRouterResult {
  if (!isRefusal(error)) return fail(error);
  if (kind === "unknown") return parseOpenRouterKey(keyBody);
  const reading = readKey(keyBody);
  return status === 403 && "usage" in reading ? ok(reading.usage) : fail(error);
}

export async function fetchOpenRouterUsage(apiKey: string): Promise<OpenRouterResult> {
  const get = (url: string): ReturnType<typeof httpFetch> =>
    httpFetch({
      url,
      token: apiKey,
      headers: { Accept: "application/json" },
      unauthorizedMessage: REJECTED_KEY,
      forbiddenMessage: REJECTED_KEY,
    });

  const keyReply = await get(KEY_URL);
  if (keyReply.error) {
    // Rate limits, server errors and network failures surface as they are, so the last good numbers stay.
    if (!isRefusal(keyReply.error)) return fail(keyReply.error);
    const fallback = await get(CREDITS_URL);
    return fallback.error ? fail(fallback.error) : parseOpenRouterCredits(fallback.data);
  }

  const kind = getOpenRouterKeyKind(keyReply.data);
  // A standard inference key can't read `/credits`; its own cap is all there is.
  if (kind === "standard") return parseOpenRouterKey(keyReply.data);
  const credits = await get(CREDITS_URL);
  if (credits.error) return afterCreditsFailed(kind, keyReply.data, credits.error, credits.status);
  return parseOpenRouterCredits(credits.data);
}
