export const AGENTAPIGATE_BASE_URL = "https://api.agentapigate.ai";
export const RAYCAST_CLIENT_SOURCE = "raycast";

const SAFE_API_ROUTE_PATH_RE = /^\/v1\/[A-Za-z0-9/_.-]+$/;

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

export function buildSafeCurlSnippet(
  routePath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const safePath = isSafeApiRoutePath(routePath) ? routePath : "/v1/catalog";
  if (platform === "win32") {
    return `curl.exe -s '${AGENTAPIGATE_BASE_URL}${safePath}?format=compact' -H "Authorization: Bearer $env:AGENTAPIGATE_API_KEY" -H 'X-Client-Source: raycast'`;
  }
  return `curl -s '${AGENTAPIGATE_BASE_URL}${safePath}?format=compact' \\\n  -H "Authorization: Bearer $AGENTAPIGATE_API_KEY" \\\n  -H 'X-Client-Source: raycast'`;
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
