import { getPreferenceValues } from "@raycast/api";
import { FeedbackResponse, ReportResponse, SearchCouponsResponse, SearchStoresResponse } from "./types";

export const DEFAULT_API_BASE = "https://pricescout.edan.io/api";
export const RAYCAST_CLIENT_ID = "raycast";
export const RAYCAST_CLIENT_VERSION = "1.0.0";
export const RAYCAST_USER_AGENT = `Pricescout-Raycast/${RAYCAST_CLIENT_VERSION} (Raycast)`;

function getApiBase(): string {
  const prefs = getPreferenceValues<Preferences>();
  const raw = (prefs.apiBaseUrl || DEFAULT_API_BASE).trim().replace(/\/+$/, "");
  return raw || DEFAULT_API_BASE;
}

export function getPreferredLanguage(): string {
  const prefs = getPreferenceValues<Preferences>();
  return prefs.language || "en";
}

function buildRaycastHeaders(isJsonPost = false): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": RAYCAST_USER_AGENT,
    "X-Client": RAYCAST_CLIENT_ID,
    "X-Client-Version": RAYCAST_CLIENT_VERSION,
    Accept: "application/json",
  };
  if (isJsonPost) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(15_000);
  const response = await fetch(url, {
    ...init,
    signal: init?.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal,
  });

  if (response.status === 429) {
    throw new Error("Rate limit reached. Please try again shortly.");
  }

  let data: T & { ok?: boolean; error?: string };
  try {
    data = (await response.json()) as T & { ok?: boolean; error?: string };
  } catch {
    throw new Error(`Invalid server response (HTTP ${response.status}).`);
  }

  if (!response.ok || data.ok === false) {
    if (data.error === "invalid_domain") {
      throw new Error("Invalid domain. Example: example.com");
    }
    if (data.error === "invalid_code") {
      throw new Error("Invalid coupon code.");
    }
    throw new Error(data.error || `API error (HTTP ${response.status})`);
  }

  return data;
}

/**
 * Fetches aggregated coupons for a domain via GET /api/search.php.
 * Identifies requests as coming from Raycast via headers and query parameter.
 */
export async function searchCoupons(
  domain: string,
  options?: { lang?: string; fresh?: boolean; signal?: AbortSignal },
): Promise<SearchCouponsResponse> {
  const lang = options?.lang || getPreferredLanguage();
  const params = new URLSearchParams({
    domain,
    lang,
    client: RAYCAST_CLIENT_ID,
  });
  if (options?.fresh) {
    params.set("fresh", "1");
  }
  const url = `${getApiBase()}/search.php?${params.toString()}`;
  return fetchJson<SearchCouponsResponse>(url, {
    method: "GET",
    headers: buildRaycastHeaders(false),
    signal: options?.signal,
  });
}

/**
 * Searches store suggestions via GET /api/stores.php?coupon=...&client=raycast.
 */
export async function searchStores(query: string, signal?: AbortSignal): Promise<SearchStoresResponse> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { ok: true, stores: [] };
  }
  const params = new URLSearchParams({
    coupon: trimmed,
    client: RAYCAST_CLIENT_ID,
  });
  const url = `${getApiBase()}/stores.php?${params.toString()}`;
  return fetchJson<SearchStoresResponse>(url, {
    method: "GET",
    headers: buildRaycastHeaders(false),
    signal,
  });
}

/**
 * Sends user feedback (worked / did not work) to POST /api/feedback.php.
 */
export async function sendCouponFeedback(params: {
  domain: string;
  code: string;
  worked: boolean;
  lang?: string;
}): Promise<FeedbackResponse> {
  const url = `${getApiBase()}/feedback.php`;
  return fetchJson<FeedbackResponse>(url, {
    method: "POST",
    headers: buildRaycastHeaders(true),
    body: JSON.stringify({
      domain: params.domain,
      code: params.code,
      worked: params.worked,
      lang: params.lang || getPreferredLanguage(),
      client: RAYCAST_CLIENT_ID,
      ext_version: `${RAYCAST_CLIENT_ID}-${RAYCAST_CLIENT_VERSION}`,
    }),
  });
}

/**
 * Submits a new coupon code to POST /api/report.php.
 * Never transmits full private page URLs – only the normalized store domain.
 */
export async function reportCoupon(params: {
  domain: string;
  code: string;
  title?: string;
  lang?: string;
}): Promise<ReportResponse> {
  const url = `${getApiBase()}/report.php`;
  return fetchJson<ReportResponse>(url, {
    method: "POST",
    headers: buildRaycastHeaders(true),
    body: JSON.stringify({
      domain: params.domain,
      code: params.code,
      title: params.title?.trim() || undefined,
      source: RAYCAST_CLIENT_ID,
      client: RAYCAST_CLIENT_ID,
      lang: params.lang || getPreferredLanguage(),
      ext_version: `${RAYCAST_CLIENT_ID}-${RAYCAST_CLIENT_VERSION}`,
    }),
  });
}
