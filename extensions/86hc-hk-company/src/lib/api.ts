import { createHash } from "node:crypto";
import { getPreferenceValues } from "@raycast/api";
import { API_BASE, CLIENT_HEADER, FREE_API_KEY_URL, REQUEST_TIMEOUT_MS } from "./constants";
import { normalizeCompanyInput, normalizeLang } from "./normalizer";
import type { AnnualReturnInspectResponse, BatchDetailResponse, DisplayLang, SearchResponse } from "./types";

export class ApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly freeApiKeyUrl: string;
  readonly topupUrl?: string;

  constructor(options: {
    message: string;
    code?: string;
    httpStatus?: number;
    freeApiKeyUrl?: string;
    topupUrl?: string;
  }) {
    super(options.message);
    this.name = "ApiError";
    this.code = options.code || "api_error";
    this.httpStatus = options.httpStatus || 0;
    this.freeApiKeyUrl = options.freeApiKeyUrl || FREE_API_KEY_URL;
    this.topupUrl = options.topupUrl;
  }
}

export function getApiKeyCacheKey(apiKey: string): string {
  const clean = String(apiKey || "").trim();
  if (!clean) {
    return "guest";
  }
  return createHash("sha256").update(clean).digest("hex").slice(0, 16);
}

export function getExtensionConfig(): { apiKey: string; apiKeyCacheKey: string; language: DisplayLang } {
  const prefs = getPreferenceValues<Preferences>();
  const apiKey = String(prefs.apiKey || "").trim();
  return {
    apiKey,
    apiKeyCacheKey: getApiKeyCacheKey(apiKey),
    language: normalizeLang(prefs.language),
  };
}

async function postJson<T extends { success?: boolean; error?: string; message?: string }>(
  path: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const { apiKey } = getExtensionConfig();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "X-86HC-Client": CLIENT_HEADER,
  };
  if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }

  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: combinedSignal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError({
      code: "network_error",
      message: "Unable to reach 86hc.com. Check your network connection and try again.",
    });
  }

  const rawText = await response.text();
  let parsed: (T & { free_api_key_url?: string; purchase_credits?: { web_cashier_url?: string } }) | null = null;
  try {
    parsed = rawText
      ? (JSON.parse(rawText) as T & {
          free_api_key_url?: string;
          purchase_credits?: { web_cashier_url?: string };
        })
      : null;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed || parsed.success === false) {
    throw new ApiError({
      code: parsed?.error || `http_${response.status}`,
      httpStatus: response.status,
      message: parsed?.message || `86hc.com returned HTTP ${response.status}.`,
      freeApiKeyUrl: parsed?.free_api_key_url || FREE_API_KEY_URL,
      topupUrl: parsed?.purchase_credits?.web_cashier_url,
    });
  }

  return parsed;
}

export async function searchCompanies(rawQuery: string, limit = 10, signal?: AbortSignal): Promise<SearchResponse> {
  const { language } = getExtensionConfig();
  const normalized = normalizeCompanyInput(rawQuery);
  return postJson<SearchResponse>(
    "/search",
    {
      query: normalized.query,
      limit,
      lang: language,
    },
    signal,
  );
}

export async function getCompanyDetail(rawIdentifier: string, signal?: AbortSignal): Promise<BatchDetailResponse> {
  const { language } = getExtensionConfig();
  const normalized = normalizeCompanyInput(rawIdentifier);
  return postJson<BatchDetailResponse>(
    "/batch-company-detail",
    {
      companies: [normalized.query],
      lang: language,
    },
    signal,
  );
}

export async function inspectAnnualReturn(
  rawIdentifier: string,
  signal?: AbortSignal,
): Promise<AnnualReturnInspectResponse> {
  const { language } = getExtensionConfig();
  const normalized = normalizeCompanyInput(rawIdentifier);
  return postJson<AnnualReturnInspectResponse>(
    "/annual-return-inspect",
    {
      identifier: normalized.query,
      lang: language,
    },
    signal,
  );
}
