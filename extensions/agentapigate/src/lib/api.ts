export const AGENTAPIGATE_BASE_URL = "https://api.agentapigate.ai";
export const RAYCAST_CLIENT_SOURCE = "raycast";

const SAFE_API_ROUTE_PATH_RE = /^\/v1\/[A-Za-z0-9/_.-]+$/;
const SAFE_PARAM_KEY_RE = /^[A-Za-z0-9_.-]+$/;
const POWERSHELL_SINGLE_QUOTE_RE = /['\u2018\u2019\u201A\u201B]/g;
const MAX_SAMPLE_DEPTH = 4;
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

function sanitizeSampleValue(rawVal: unknown, depth = 0): unknown {
  if (depth > MAX_SAMPLE_DEPTH || rawVal === null || rawVal === undefined) {
    return undefined;
  }
  if (typeof rawVal === "string") {
    const cleaned = rawVal.replace(/[\r\n\0]/g, " ").trim();
    return cleaned || undefined;
  }
  if (typeof rawVal === "number") {
    return Number.isFinite(rawVal) ? rawVal : undefined;
  }
  if (typeof rawVal === "boolean") {
    return rawVal;
  }
  if (Array.isArray(rawVal)) {
    const cleanArr: unknown[] = [];
    for (const item of rawVal) {
      const sanitizedItem = sanitizeSampleValue(item, depth + 1);
      if (sanitizedItem !== undefined) {
        cleanArr.push(sanitizedItem);
      }
    }
    return cleanArr.length > 0 ? cleanArr : undefined;
  }
  if (Object.prototype.toString.call(rawVal) === "[object Object]") {
    const cleanObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawVal as Record<string, unknown>)) {
      if (!SAFE_PARAM_KEY_RE.test(k)) continue;
      const sanitizedVal = sanitizeSampleValue(v, depth + 1);
      if (sanitizedVal !== undefined) {
        cleanObj[k] = sanitizedVal;
      }
    }
    return Object.keys(cleanObj).length > 0 ? cleanObj : undefined;
  }
  return undefined;
}

function sanitizeSampleEntries(
  sampleParams?: Record<string, unknown>,
): Array<[string, unknown]> {
  if (
    !sampleParams ||
    Object.prototype.toString.call(sampleParams) !== "[object Object]"
  ) {
    return [];
  }
  const entries: Array<[string, unknown]> = [];
  for (const [rawKey, rawVal] of Object.entries(sampleParams)) {
    if (!SAFE_PARAM_KEY_RE.test(rawKey)) continue;
    const sanitizedVal = sanitizeSampleValue(rawVal, 0);
    if (sanitizedVal !== undefined) {
      entries.push([rawKey, sanitizedVal]);
    }
  }
  return entries;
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
  const sampleEntries =
    typeof endpointOrPath === "string"
      ? []
      : sanitizeSampleEntries(endpointOrPath.sample_params);

  const quoteLiteral =
    platform === "win32" ? quotePowerShellSingle : quotePosixSingle;

  if (method === "POST") {
    const bodyObj = Object.fromEntries(sampleEntries);
    const bodyJson = JSON.stringify(bodyObj);
    const targetUrl = `${AGENTAPIGATE_BASE_URL}${safePath}`;
    if (platform === "win32") {
      return `curl.exe -s -X POST ${quoteLiteral(targetUrl)} -H "Authorization: Bearer $env:AGENTAPIGATE_API_KEY" -H ${quoteLiteral("Content-Type: application/json")} -H ${quoteLiteral("X-Client-Source: raycast")} --data-raw ${quoteLiteral(bodyJson)}`;
    }
    return `curl -s -X POST ${quoteLiteral(targetUrl)} \\\n  -H "Authorization: Bearer $AGENTAPIGATE_API_KEY" \\\n  -H ${quoteLiteral("Content-Type: application/json")} \\\n  -H ${quoteLiteral("X-Client-Source: raycast")} \\\n  --data-raw ${quoteLiteral(bodyJson)}`;
  }

  const qs = new URLSearchParams();
  for (const [k, v] of sampleEntries) {
    if (Array.isArray(v)) {
      const allPrimitive = v.every(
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
    } else if (v && typeof v === "object") {
      qs.set(k, JSON.stringify(v));
    } else {
      qs.set(k, String(v));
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

export function buildRaycastHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Client-Source": RAYCAST_CLIENT_SOURCE,
  };
  const trimmed = (apiKey || "").trim();
  if (trimmed) {
    headers.Authorization = `Bearer ${trimmed}`;
  }
  return headers;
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
  const res = await fetchImpl(url.toString(), {
    method: "GET",
    headers: buildRaycastHeaders(opts.apiKey),
  });
  if (!res.ok) {
    throw new Error(formatHttpErrorMessage("Catalog request", res.status));
  }
  const payload = (await res.json()) as {
    data?: { endpoints?: CatalogEndpointItem[] };
  };
  return payload.data?.endpoints ?? [];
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

  const res = await fetchImpl(target.toString(), {
    method: "GET",
    headers: buildRaycastHeaders(opts.apiKey),
  });
  if (!res.ok) {
    throw new Error(formatHttpErrorMessage("Extraction", res.status));
  }
  const payload = (await res.json()) as {
    meta?: { cost_usd?: number };
    data?: {
      markdown?: unknown;
      content?: unknown;
      text?: unknown;
      title?: unknown;
    };
  };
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

  const res = await fetchImpl(target.toString(), {
    method: "GET",
    headers: buildRaycastHeaders(opts.apiKey),
  });
  if (!res.ok) {
    throw new Error(formatHttpErrorMessage("Web search", res.status));
  }
  const payload = (await res.json()) as {
    data?: {
      items?: unknown[];
      results?: unknown[];
      organic?: unknown[];
    };
  };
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
