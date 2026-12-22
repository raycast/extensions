import * as os from "node:os";

import { resolveAntigravityAccessToken } from "./auth.ts";
import {
  extractAntigravityPlanFromLoadCodeAssist,
  extractEmailFromUserInfo,
  mergeAntigravityQuotaGroups,
  parseAntigravityQuotaSummaryResponse,
  parseAntigravityUserQuotaResponse,
} from "./parser.ts";
import type { AntigravityError, AntigravityUsage } from "./types.ts";

const QUOTA_SUMMARY_URL = "https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary";
const USER_QUOTA_URL = "https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota";
const LOAD_CODE_ASSIST_URL = "https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const DEFAULT_TIMEOUT_MS = 15_000;

export type AccessTokenResolver = () => Promise<string | null>;
export type JsonPoster = (
  url: string,
  accessToken: string,
  body: Record<string, unknown>,
  timeoutMs: number,
) => Promise<{ data: unknown; error: AntigravityError | null }>;
export type JsonGetter = (
  url: string,
  accessToken: string,
  timeoutMs: number,
) => Promise<{ data: unknown; error: AntigravityError | null }>;

function antigravityUserAgent(): string {
  return `antigravity/1.11.3 ${os.type()}/${os.arch()}`;
}

async function requestJson(
  url: string,
  accessToken: string,
  timeoutMs: number,
  init: { method: "GET" | "POST"; body?: Record<string, unknown> },
): Promise<{ data: unknown; error: AntigravityError | null }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": antigravityUserAgent(),
        ...(init.method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: init.method === "POST" ? JSON.stringify(init.body ?? {}) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        data: null,
        error: {
          type: "api_error",
          message: `Antigravity Cloud Code API error: HTTP ${response.status}`,
        },
      };
    }

    return { data: await response.json(), error: null };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return {
        data: null,
        error: { type: "network_error", message: "Antigravity Cloud Code request timed out" },
      };
    }

    return {
      data: null,
      error: {
        type: "network_error",
        message: error instanceof Error ? error.message : "Antigravity Cloud Code request failed",
      },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function postJson(
  url: string,
  accessToken: string,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ data: unknown; error: AntigravityError | null }> {
  return requestJson(url, accessToken, timeoutMs, { method: "POST", body });
}

async function getJson(
  url: string,
  accessToken: string,
  timeoutMs: number,
): Promise<{ data: unknown; error: AntigravityError | null }> {
  return requestJson(url, accessToken, timeoutMs, { method: "GET" });
}

/**
 * Fetch Antigravity quota via stored Google OAuth credentials (no local language_server).
 * Returns null when no usable credentials are available (caller should keep the probe error).
 */
export async function fetchAntigravityOauthUsage(
  resolveAccessToken: AccessTokenResolver = resolveAntigravityAccessToken,
  post: JsonPoster = postJson,
  get: JsonGetter = getJson,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ usage: AntigravityUsage | null; error: AntigravityError | null } | null> {
  const accessToken = await resolveAccessToken();
  if (!accessToken) {
    return null;
  }

  const [summaryResult, userQuotaResult, assistResult, userInfoResult] = await Promise.all([
    post(QUOTA_SUMMARY_URL, accessToken, {}, timeoutMs),
    post(USER_QUOTA_URL, accessToken, {}, timeoutMs),
    post(LOAD_CODE_ASSIST_URL, accessToken, {}, timeoutMs),
    get(USERINFO_URL, accessToken, timeoutMs),
  ]);

  const account = {
    email: userInfoResult.error ? null : extractEmailFromUserInfo(userInfoResult.data),
    plan: assistResult.error ? null : extractAntigravityPlanFromLoadCodeAssist(assistResult.data),
  };

  // Merge per model family: summary buckets carry explicit weekly/5h labels,
  // per-model windows carry reset times; each fills the other's gaps, so a
  // family missing from the summary (e.g. Gemini) keeps its pool.
  const summaryParsed = summaryResult.error ? null : parseAntigravityQuotaSummaryResponse(summaryResult.data, account);
  const userQuotaParsed = userQuotaResult.error
    ? null
    : parseAntigravityUserQuotaResponse(userQuotaResult.data, account);
  const userQuota = userQuotaParsed?.usage;

  const models = userQuota?.models ?? [];
  const quotaGroups = mergeAntigravityQuotaGroups(
    summaryParsed?.usage?.quotaGroups ?? [],
    userQuota?.quotaGroups ?? [],
  );

  if (models.length === 0 && quotaGroups.length === 0) {
    const error = userQuotaResult.error ?? summaryResult.error ?? userQuotaParsed?.error ?? summaryParsed?.error;
    return {
      usage: null,
      error: error ?? { type: "parse_error", message: "No Antigravity quota data available" },
    };
  }

  return {
    usage: {
      accountEmail: account.email,
      accountPlan: account.plan,
      models,
      primaryModel: userQuota?.primaryModel ?? null,
      secondaryModel: userQuota?.secondaryModel ?? null,
      tertiaryModel: userQuota?.tertiaryModel ?? null,
      quotaGroups,
    },
    error: null,
  };
}
