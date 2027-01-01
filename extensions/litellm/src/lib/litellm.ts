import { setTimeout as delay } from "node:timers/promises";
import { environment, getPreferenceValues } from "@raycast/api";

export interface DailyMetrics {
  spend: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  api_requests: number;
}

/**
 * A per-model (or per-provider/key) breakdown entry.
 *
 * LiteLLM nests the actual numbers under `metrics` (e.g.
 * `breakdown.models["gpt-5.5"].metrics.spend`), but some versions expose the
 * fields at the top level. We accept both shapes and normalise on read.
 */
export interface ModelBreakdown {
  metrics?: {
    spend?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    api_requests?: number;
  };
  spend?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  api_requests?: number;
}

export interface DailyActivityResult {
  date: string;
  metrics: DailyMetrics;
  breakdown?: {
    models?: Record<string, ModelBreakdown>;
    providers?: Record<string, ModelBreakdown>;
    api_keys?: Record<string, ModelBreakdown>;
  };
}

export interface DailyActivityMetadata {
  total_spend: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens?: number;
  total_api_requests: number;
  page?: number;
  total_pages?: number;
  has_more?: boolean;
}

export interface DailyActivityResponse {
  results: DailyActivityResult[];
  metadata: DailyActivityMetadata;
}

/** Aggregated numbers for an arbitrary window, plus a merged per-model breakdown. */
export interface UsageTotals {
  spend: number;
  totalTokens: number;
  apiRequests: number;
}

export interface Config {
  baseUrl: string;
  apiKey: string;
}

export function getConfig(): Config {
  const { baseUrl, apiKey } = getPreferenceValues<Preferences>();
  return { baseUrl: baseUrl.trim().replace(/\/+$/, ""), apiKey: apiKey.trim() };
}

// Retry transient failures (network blips, timeouts, 5xx) a couple of times with
// short linear backoff. Auth/config errors (401/403/4xx) are never retried.
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 300;
const REQUEST_TIMEOUT_MS = 15000;
const WIDGET_REFRESH_TIMEOUT_MS = 24000;

// Activity and budget refresh in parallel. Each gets a single deadline, leaving
// time for the widget to render cached data or an error before Raycast stops it.
function widgetRefreshDeadline(): AbortSignal | undefined {
  return environment?.entryPointType === "widget" ? AbortSignal.timeout(WIDGET_REFRESH_TIMEOUT_MS) : undefined;
}

function checkWidgetDeadline(deadline?: AbortSignal) {
  if (deadline?.aborted) throw new Error("LiteLLM widget refresh timed out.");
}

async function retryDelay(attempt: number, deadline?: AbortSignal) {
  try {
    await delay(RETRY_DELAY_MS * (attempt + 1), undefined, { signal: deadline });
  } catch (error) {
    checkWidgetDeadline(deadline);
    throw error;
  }
}

// Widget runs time out after 30s, so they get a tighter request budget.
function requestBudget() {
  return environment?.entryPointType === "widget"
    ? { maxRetries: 1, timeoutMs: 8000 }
    : { maxRetries: MAX_RETRIES, timeoutMs: REQUEST_TIMEOUT_MS };
}

async function request<T>(path: string, { baseUrl, apiKey }: Config, deadline?: AbortSignal): Promise<T> {
  const url = `${baseUrl}${path}`;
  const { maxRetries, timeoutMs } = requestBudget();

  for (let attempt = 0; ; attempt++) {
    checkWidgetDeadline(deadline);
    const requestTimeout = AbortSignal.timeout(timeoutMs);
    const signal = deadline ? AbortSignal.any([deadline, requestTimeout]) : requestTimeout;
    let response: Response;
    try {
      // Bail out so an unreachable/slow proxy can't hang the command.
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal,
      });
    } catch (error) {
      checkWidgetDeadline(deadline);
      // Network error or timeout — retry, then give up with a friendly message.
      if (attempt < maxRetries) {
        console.error(`Request to ${url} failed (attempt ${attempt + 1}), retrying:`, error);
        await retryDelay(attempt, deadline);
        continue;
      }
      console.error(`Request to ${url} failed after ${attempt + 1} attempts:`, error);
      throw new Error(`Could not reach ${baseUrl}. Check the Base URL in preferences.`);
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error("Unauthorized. Check your Virtual Key and Base URL in preferences.");
    }
    // Server errors are usually transient — retry before surfacing them.
    if (response.status >= 500 && attempt < maxRetries) {
      console.error(`${url} returned ${response.status} (attempt ${attempt + 1}), retrying`);
      await retryDelay(attempt, deadline);
      continue;
    }
    if (!response.ok) {
      throw new Error(`LiteLLM returned ${response.status} ${response.statusText}`);
    }
    try {
      const data = (await response.json()) as T;
      checkWidgetDeadline(deadline);
      return data;
    } catch (error) {
      checkWidgetDeadline(deadline);
      throw error;
    }
  }
}

/** Local-time date formatted as YYYY-MM-DD. */
export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

export function startOfMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/** Monday of the current calendar week at local midnight. */
export function startOfWeek(): Date {
  const now = new Date();
  const diff = (now.getDay() + 6) % 7; // days since Monday (Sun=0 → 6)
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff);
}

export interface UserBudget {
  maxBudget: number | null;
  spend: number | null;
  duration: string | null;
  resetAt: string | null;
}

/** Keep only budget fields: /user/info also returns keys and other user information. */
export async function fetchUserBudget(config: Config): Promise<UserBudget> {
  const response = await request<{
    user_info?: {
      max_budget?: unknown;
      spend?: unknown;
      budget_duration?: unknown;
      budget_reset_at?: unknown;
    } | null;
  }>("/user/info", config, widgetRefreshDeadline());
  const user = response.user_info;
  if (!user) throw new Error("LiteLLM did not return user budget information.");

  function amount(value: unknown): number | null {
    if (value == null) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new Error("LiteLLM returned an invalid user budget amount.");
    }
    return value;
  }

  return {
    maxBudget: amount(user.max_budget),
    spend: amount(user.spend),
    duration: typeof user.budget_duration === "string" ? user.budget_duration : null,
    resetAt: typeof user.budget_reset_at === "string" ? user.budget_reset_at : null,
  };
}

/**
 * Fetch daily activity across the user's keys.
 *
 * The endpoint paginates the raw daily rows (one per date × key × model) *before*
 * grouping them into `results`, so a single page under-counts spend and per-model
 * totals. We page through every page and concatenate the rows — duplicate dates
 * across page boundaries are fine since all downstream aggregation sums them.
 */
export async function fetchDailyActivity(
  startDate: string,
  endDate: string,
  config: Config,
): Promise<DailyActivityResponse> {
  const deadline = widgetRefreshDeadline();
  const pageSize = 1000;
  const maxPages = 100; // safety valve against a misbehaving `has_more`
  const results: DailyActivityResult[] = [];
  let metadata: DailyActivityMetadata | undefined;

  for (let page = 1; page <= maxPages; page++) {
    const query = `start_date=${startDate}&end_date=${endDate}&page=${page}&page_size=${pageSize}`;
    const response = await request<DailyActivityResponse>(`/user/daily/activity?${query}`, config, deadline);
    results.push(...(response.results ?? []));
    metadata = response.metadata;

    const totalPages = response.metadata?.total_pages ?? 1;
    const hasMore = response.metadata?.has_more ?? page < totalPages;
    if (!hasMore) break;
  }

  return {
    results,
    metadata: metadata ?? {
      total_spend: 0,
      total_prompt_tokens: 0,
      total_completion_tokens: 0,
      total_api_requests: 0,
    },
  };
}

/** Sum the given result rows and normalise total tokens (which some versions omit). */
export function sumResults(results: DailyActivityResult[]): UsageTotals {
  return results.reduce<UsageTotals>(
    (acc, r) => {
      const m = r.metrics;
      const total = m.total_tokens || (m.prompt_tokens ?? 0) + (m.completion_tokens ?? 0);
      acc.spend += m.spend ?? 0;
      acc.totalTokens += total;
      acc.apiRequests += m.api_requests ?? 0;
      return acc;
    },
    { spend: 0, totalTokens: 0, apiRequests: 0 },
  );
}

/** Merge per-model breakdowns across result rows, sorted by spend descending. */
/** Today's and month-to-date totals from a month-to-date daily activity response. */
export function summarizeMonth(results: DailyActivityResult[], todayStr: string) {
  return {
    today: sumResults(results.filter((r) => r.date === todayStr)),
    month: sumResults(results),
  };
}

export function mergeModelBreakdown(results: DailyActivityResult[]): Array<{ model: string } & UsageTotals> {
  const merged = new Map<string, UsageTotals>();
  for (const r of results) {
    const models = r.breakdown?.models ?? {};
    for (const [model, b] of Object.entries(models)) {
      // Numbers live under `metrics` on newer LiteLLM, at the top level on older ones.
      const m = b.metrics ?? b;
      const total = m.total_tokens || (m.prompt_tokens ?? 0) + (m.completion_tokens ?? 0);
      const current = merged.get(model) ?? { spend: 0, totalTokens: 0, apiRequests: 0 };
      current.spend += m.spend ?? 0;
      current.totalTokens += total;
      current.apiRequests += m.api_requests ?? 0;
      merged.set(model, current);
    }
  }
  // Most expensive first: by spend, then request count as a tie-breaker.
  return Array.from(merged.entries())
    .map(([model, totals]) => ({ model, ...totals }))
    .sort((a, b) => b.spend - a.spend || b.apiRequests - a.apiRequests);
}

export function formatUSD(amount: number): string {
  // Show more precision for very small amounts so tiny spend is still visible.
  const digits = amount > 0 && amount < 0.01 ? 4 : 2;
  return `$${amount.toFixed(digits)}`;
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

export function getBaseUrl(): string {
  return getConfig().baseUrl;
}
