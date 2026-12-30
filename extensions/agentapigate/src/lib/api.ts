export const AGENTAPIGATE_BASE_URL = "https://api.agentapigate.ai";
export const RAYCAST_CLIENT_SOURCE = "raycast";

const SAFE_API_ROUTE_PATH_RE = /^\/v1\/[A-Za-z0-9/_.-]+$/;
const SAFE_PARAM_KEY_RE = /^[A-Za-z0-9_.-]+$/;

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

function quotePosixSingle(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function quotePowerShellSingle(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sanitizeSampleEntries(
  sampleParams?: Record<string, unknown>,
): Array<[string, unknown]> {
  if (!sampleParams || typeof sampleParams !== "object") return [];
  const entries: Array<[string, unknown]> = [];
  for (const [rawKey, rawVal] of Object.entries(sampleParams)) {
    if (!SAFE_PARAM_KEY_RE.test(rawKey)) continue;
    if (rawVal === null || rawVal === undefined || rawVal === "") continue;
    if (typeof rawVal === "string") {
      const cleaned = rawVal.replace(/[\r\n\0]/g, " ").trim();
      if (cleaned) entries.push([rawKey, cleaned]);
    } else if (typeof rawVal === "number" || typeof rawVal === "boolean") {
      entries.push([rawKey, rawVal]);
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
    qs.set(k, String(v));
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
    throw new Error(`Catalog request failed with HTTP ${res.status}`);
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
  const target = new URL(`${AGENTAPIGATE_BASE_URL}/v1/web/extract/markdown`);
  target.searchParams.set("url", opts.url.trim());
  target.searchParams.set("include_links", "true");
  target.searchParams.set("format", "json");

  const res = await fetchImpl(target.toString(), {
    method: "GET",
    headers: buildRaycastHeaders(opts.apiKey),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Extraction failed (HTTP ${res.status}): ${errText.slice(0, 200)}`,
    );
  }
  const payload = (await res.json()) as {
    meta?: { cost_usd?: number };
    data?: {
      markdown?: string;
      content?: string;
      text?: string;
      title?: string;
    };
  };
  const md =
    payload.data?.markdown ||
    payload.data?.content ||
    payload.data?.text ||
    JSON.stringify(payload.data ?? payload, null, 2);
  return {
    markdown: md,
    title: payload.data?.title,
    costUsd: payload.meta?.cost_usd,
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
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Web search failed (HTTP ${res.status}): ${errText.slice(0, 200)}`,
    );
  }
  const payload = (await res.json()) as {
    data?: {
      items?: WebSearchResultItem[];
      results?: WebSearchResultItem[];
      organic?: WebSearchResultItem[];
    };
  };
  return (
    payload.data?.items ?? payload.data?.results ?? payload.data?.organic ?? []
  );
}
