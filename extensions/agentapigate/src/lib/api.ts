export const AGENTAPIGATE_BASE_URL = "https://api.agentapigate.ai";
export const RAYCAST_CLIENT_SOURCE = "raycast";

const SAFE_API_ROUTE_PATH_RE = /^\/v1\/[A-Za-z0-9/_.-]+$/;
const POWERSHELL_SINGLE_QUOTE_RE = /['\u2018\u2019\u201A\u201B]/g;
export const MAX_SAMPLE_DEPTH = 8;
const MAX_RESULT_TITLE_LEN = 300;
const MAX_RESULT_SNIPPET_LEN = 600;

export interface CatalogEndpointItem {
  id: string;
  slug: string;
  route_path: string;
  pack: string;
  title: string;
  summary: string;
  description?: string;
  method: string;
  price_usd: number;
  p50_latency_ms?: number | null;
  sample_params?: Record<string, unknown>;
}

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet?: string;
  description?: string;
  position?: number;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export function isSafeApiRoutePath(routePath: string): boolean {
  return SAFE_API_ROUTE_PATH_RE.test(routePath);
}

export function validateSafeHttpUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("Enter a valid http:// or https:// URL.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid http:// or https:// URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  if (parsed.username || parsed.password) {
    throw new Error(
      "URLs with embedded credentials (user:pass@) are not allowed.",
    );
  }
  if (!parsed.hostname) {
    throw new Error("Enter a valid http:// or https:// URL.");
  }
  return parsed.toString();
}

export function tryValidateSafeHttpUrl(
  rawUrl: string | null | undefined,
): string | null {
  if (!rawUrl) return null;
  try {
    return validateSafeHttpUrl(rawUrl);
  } catch {
    return null;
  }
}

function sanitizeResultHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !parsed.hostname
    ) {
      return null;
    }
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function formatHttpErrorMessage(context: string, status: number): string {
  if (status === 401 || status === 403) {
    return `Authentication failed (HTTP ${status}). Check your API key in Extension Preferences.`;
  }
  if (status === 402) {
    return "Insufficient prepaid credits (HTTP 402).";
  }
  if (status === 400 || status === 422) {
    return `Invalid request parameters (HTTP ${status}).`;
  }
  if (status === 429) {
    return "Rate limit reached (HTTP 429). Please wait and retry.";
  }
  return `${context} failed (HTTP ${status}).`;
}

function quotePosixSingle(value: string): string {
  const clean = value.replace(/\0/g, "");
  return `'${clean.replace(/'/g, `'\\''`)}'`;
}

export function quotePowerShellSingle(value: string): string {
  const clean = value.replace(/[\r\n\0]/g, " ");
  return `'${clean.replace(POWERSHELL_SINGLE_QUOTE_RE, (ch) => ch + ch)}'`;
}

const SAMPLE_PARAMS_ERROR_MESSAGE =
  "Sample parameters exceed maximum nesting depth or contain unsupported non-JSON values.";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function assertJsonSampleValue(
  value: unknown,
  depth: number,
  maxDepth: number,
  ancestors: WeakSet<object>,
): void {
  if (depth > maxDepth) {
    throw new Error(SAMPLE_PARAMS_ERROR_MESSAGE);
  }
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(SAMPLE_PARAMS_ERROR_MESSAGE);
    }
    return;
  }
  const isArray = Array.isArray(value);
  if (!isArray && !isPlainObject(value)) {
    // undefined, bigint, function, symbol, Date, Map, Set, class instances ...
    throw new Error(SAMPLE_PARAMS_ERROR_MESSAGE);
  }
  const obj = value as object;
  if (ancestors.has(obj)) {
    throw new Error(SAMPLE_PARAMS_ERROR_MESSAGE);
  }
  ancestors.add(obj);
  if (isArray) {
    const arr = value as unknown[];
    for (let i = 0; i < arr.length; i += 1) {
      if (!(i in arr)) {
        // sparse hole: JSON.stringify would silently turn it into null
        throw new Error(SAMPLE_PARAMS_ERROR_MESSAGE);
      }
      assertJsonSampleValue(arr[i], depth + 1, maxDepth, ancestors);
    }
  } else {
    for (const v of Object.values(value as Record<string, unknown>)) {
      assertJsonSampleValue(v, depth + 1, maxDepth, ancestors);
    }
  }
  // Only ancestors count as cycles; the same object reused in two sibling
  // branches is still valid JSON.
  ancestors.delete(obj);
}

/**
 * Strict, non-mutating JSON validator for catalog `sample_params`.
 * Returns the input object unchanged (every key, element, null, "", [] and {}
 * is kept as-is) or throws when it is not representable as plain JSON or is
 * nested deeper than `maxDepth`. Never drops fields or shifts array items.
 */
export function validateSampleParamsObject(
  sampleParams: unknown,
  maxDepth: number = MAX_SAMPLE_DEPTH,
): Record<string, unknown> {
  if (!isPlainObject(sampleParams)) {
    throw new Error(SAMPLE_PARAMS_ERROR_MESSAGE);
  }
  assertJsonSampleValue(sampleParams, 0, maxDepth, new WeakSet<object>());
  return sampleParams;
}

async function parseJsonObjectResponse<T>(
  res: { json(): Promise<unknown> },
  context: string,
): Promise<T> {
  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch {
    throw new Error(`${context} returned an invalid JSON response.`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${context} returned an unexpected response format.`);
  }
  return parsed as T;
}

export function buildSafeCurlSnippet(
  endpointOrPath:
    | string
    | Pick<CatalogEndpointItem, "route_path" | "method" | "sample_params">,
  platform: NodeJS.Platform = process.platform,
): string {
  const routePath =
    typeof endpointOrPath === "string"
      ? endpointOrPath
      : endpointOrPath.route_path;
  const rawMethod =
    typeof endpointOrPath === "string"
      ? "GET"
      : (endpointOrPath.method || "GET").toUpperCase();
  const method = rawMethod === "POST" ? "POST" : "GET";
  const safePath = isSafeApiRoutePath(routePath) ? routePath : "/v1/catalog";
  const validParams: Record<string, unknown> =
    typeof endpointOrPath === "string" ||
    endpointOrPath.sample_params === undefined
      ? {}
      : validateSampleParamsObject(endpointOrPath.sample_params);

  const quoteLiteral =
    platform === "win32" ? quotePowerShellSingle : quotePosixSingle;

  if (method === "POST") {
    const bodyObj = validParams;
    const bodyJson = JSON.stringify(bodyObj);
    const targetUrl = `${AGENTAPIGATE_BASE_URL}${safePath}`;
    if (platform === "win32") {
      return `curl.exe -s -X POST ${quoteLiteral(targetUrl)} -H "Authorization: Bearer $env:AGENTAPIGATE_API_KEY" -H ${quoteLiteral("Content-Type: application/json")} -H ${quoteLiteral("X-Client-Source: raycast")} --data-raw ${quoteLiteral(bodyJson)}`;
    }
    return `curl -s -X POST ${quoteLiteral(targetUrl)} \\\n  -H "Authorization: Bearer $AGENTAPIGATE_API_KEY" \\\n  -H ${quoteLiteral("Content-Type: application/json")} \\\n  -H ${quoteLiteral("X-Client-Source: raycast")} \\\n  --data-raw ${quoteLiteral(bodyJson)}`;
  }

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(validParams)) {
    if (Array.isArray(v)) {
      const allPrimitive =
        v.length > 0 &&
        v.every(
          (item) =>
            typeof item === "string" ||
            typeof item === "number" ||
            typeof item === "boolean",
        );
      if (allPrimitive) {
        for (const item of v) {
          qs.append(k, String(item));
        }
      } else {
        qs.set(k, JSON.stringify(v));
      }
    } else if (v !== null && typeof v === "object") {
      qs.set(k, JSON.stringify(v));
    } else {
      qs.set(k, v === null ? "null" : String(v));
    }
  }
  if (!qs.has("format")) {
    qs.set("format", "compact");
  }
  const fullUrl = `${AGENTAPIGATE_BASE_URL}${safePath}?${qs.toString()}`;

  if (platform === "win32") {
    return `curl.exe -s -X GET ${quoteLiteral(fullUrl)} -H "Authorization: Bearer $env:AGENTAPIGATE_API_KEY" -H ${quoteLiteral("X-Client-Source: raycast")}`;
  }
  return `curl -s -X GET ${quoteLiteral(fullUrl)} \\\n  -H "Authorization: Bearer $AGENTAPIGATE_API_KEY" \\\n  -H ${quoteLiteral("X-Client-Source: raycast")}`;
}

export function tryBuildSafeCurlSnippet(
  endpointOrPath:
    | string
    | Pick<CatalogEndpointItem, "route_path" | "method" | "sample_params">,
  platform: NodeJS.Platform = process.platform,
): string | null {
  try {
    return buildSafeCurlSnippet(endpointOrPath, platform);
  } catch {
    return null;
  }
}

const INVALID_API_KEY_MESSAGE =
  "Invalid API key format. Check your AgentAPIGate API Key in Extension Preferences and remove any spaces or line breaks.";
const MISSING_API_KEY_MESSAGE =
  "AgentAPIGate API Key is required. Set it in Raycast Extension Preferences.";
const VISIBLE_ASCII_TOKEN_RE = /^[\x21-\x7e]+$/;

// Returns the trimmed key ("" when unset). A non-empty key must be visible ASCII only, so a
// pasted line break, control character, inner space or non-ASCII byte can never reach a header.
// The error message is static and never includes the key.
export function validateApiKeyForHeader(rawApiKey?: string | null): string {
  const trimmed = typeof rawApiKey === "string" ? rawApiKey.trim() : "";
  if (trimmed && !VISIBLE_ASCII_TOKEN_RE.test(trimmed)) {
    throw new Error(INVALID_API_KEY_MESSAGE);
  }
  return trimmed;
}

export function buildRaycastHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Client-Source": RAYCAST_CLIENT_SOURCE,
  };
  const trimmed = validateApiKeyForHeader(apiKey);
  if (trimmed) {
    headers.Authorization = `Bearer ${trimmed}`;
  }
  return headers;
}

function buildRequiredKeyHeaders(apiKey?: string): Record<string, string> {
  const headers = buildRaycastHeaders(apiKey);
  if (!headers.Authorization) {
    throw new Error(MISSING_API_KEY_MESSAGE);
  }
  return headers;
}

// Low-level fetch rejections (DNS/TLS/invalid header) can carry request headers or URLs in their
// message, so they are replaced with a static error before reaching any UI.
export async function performSafeFetch(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  label: string,
): ReturnType<FetchLike> {
  try {
    return await fetchImpl(url, init);
  } catch {
    throw new Error(
      `${label} failed due to a network error. Please check your connection and try again.`,
    );
  }
}

export async function fetchCatalogEndpoints(
  opts: { query?: string; category?: string; apiKey?: string },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<CatalogEndpointItem[]> {
  const url = new URL(`${AGENTAPIGATE_BASE_URL}/v1/catalog`);
  if (opts.query && opts.query.trim()) {
    url.searchParams.set("q", opts.query.trim());
  }
  if (opts.category && opts.category !== "all") {
    url.searchParams.set("category", opts.category);
  }
  const headers = buildRaycastHeaders(opts.apiKey);
  const res = await performSafeFetch(
    fetchImpl,
    url.toString(),
    { method: "GET", headers },
    "Catalog request",
  );
  if (!res.ok) {
    throw new Error(formatHttpErrorMessage("Catalog request", res.status));
  }
  const payload = await parseJsonObjectResponse<{
    data?: { endpoints?: unknown };
  }>(res, "Catalog request");
  return Array.isArray(payload.data?.endpoints)
    ? (payload.data.endpoints as CatalogEndpointItem[])
    : [];
}

export async function extractWebpageToMarkdown(
  opts: { url: string; apiKey: string },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<{ markdown: string; title?: string; costUsd?: number }> {
  const safeUrl = validateSafeHttpUrl(opts.url);
  const target = new URL(`${AGENTAPIGATE_BASE_URL}/v1/web/extract/markdown`);
  target.searchParams.set("url", safeUrl);
  target.searchParams.set("include_links", "true");
  target.searchParams.set("format", "json");

  const headers = buildRequiredKeyHeaders(opts.apiKey);
  const res = await performSafeFetch(
    fetchImpl,
    target.toString(),
    { method: "GET", headers },
    "Extraction",
  );
  if (!res.ok) {
    throw new Error(formatHttpErrorMessage("Extraction", res.status));
  }
  const payload = await parseJsonObjectResponse<{
    meta?: { cost_usd?: number };
    data?: {
      markdown?: unknown;
      content?: unknown;
      text?: unknown;
      title?: unknown;
    };
  }>(res, "Extraction");
  const rawMd = [
    payload.data?.markdown,
    payload.data?.content,
    payload.data?.text,
  ].find((v): v is string => typeof v === "string" && v.trim().length > 0);
  if (!rawMd) {
    throw new Error("No readable Markdown content was returned for this URL.");
  }
  const safeTitle =
    typeof payload.data?.title === "string" && payload.data.title.trim()
      ? payload.data.title.trim().slice(0, MAX_RESULT_TITLE_LEN)
      : undefined;
  return {
    markdown: rawMd,
    title: safeTitle,
    costUsd:
      typeof payload.meta?.cost_usd === "number"
        ? payload.meta.cost_usd
        : undefined,
  };
}

export async function searchLiveWebResults(
  opts: { query: string; limit?: number; apiKey: string },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<WebSearchResultItem[]> {
  const target = new URL(`${AGENTAPIGATE_BASE_URL}/v1/search/google/web`);
  target.searchParams.set("q", opts.query.trim());
  target.searchParams.set("limit", String(opts.limit ?? 10));
  target.searchParams.set("format", "json");

  const headers = buildRequiredKeyHeaders(opts.apiKey);
  const res = await performSafeFetch(
    fetchImpl,
    target.toString(),
    { method: "GET", headers },
    "Web search",
  );
  if (!res.ok) {
    throw new Error(formatHttpErrorMessage("Web search", res.status));
  }
  const payload = await parseJsonObjectResponse<{
    data?: {
      items?: unknown[];
      results?: unknown[];
      organic?: unknown[];
    };
  }>(res, "Web search");
  const rawList =
    payload.data?.items ?? payload.data?.results ?? payload.data?.organic ?? [];
  if (!Array.isArray(rawList)) {
    return [];
  }

  const sanitized: WebSearchResultItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const safeUrl = sanitizeResultHttpUrl(obj.url);
    if (!safeUrl) continue;
    const rawTitle =
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim().slice(0, MAX_RESULT_TITLE_LEN)
        : safeUrl;
    const rawSnippetSrc =
      typeof obj.snippet === "string"
        ? obj.snippet
        : typeof obj.description === "string"
          ? obj.description
          : "";
    const safeSnippet = rawSnippetSrc.trim().slice(0, MAX_RESULT_SNIPPET_LEN);
    sanitized.push({
      title: rawTitle,
      url: safeUrl,
      snippet: safeSnippet,
      ...(typeof obj.position === "number" && Number.isFinite(obj.position)
        ? { position: obj.position }
        : {}),
    });
  }
  return sanitized;
}
