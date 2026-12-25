import { getPreferenceValues } from "@raycast/api";
import { readPath } from "./format";

const DEFAULT_SERVER_URL = "https://winwith.conquerorapp.com";

export type Project = {
  id: string;
  name: string;
  domain?: string | null;
  locationCode: number;
  languageCode: string;
  url: string;
};

export type ResearchRow = {
  keyword: string;
  searchVolume: number | null;
  keywordDifficulty: number | null;
  cpc: number | null;
  competition: number | null;
  intent?: string | null;
};

type SeedResult =
  { seed: string; ok: true; rowCount: number; rows: ResearchRow[] } | { seed: string; ok: false; error: string };

export type DomainOverview = {
  domain?: string;
  organicTraffic?: number | null;
  organicKeywords?: number | null;
  backlinks?: number | null;
  referringDomains?: number | null;
};

export type RankedKeyword = {
  keyword: string;
  rank: number | null;
  volume: number | null;
  cpc: number | null;
  url: string | null;
};

export type SerpItem = {
  type?: string | null;
  rank: number | null;
  title: string | null;
  url: string | null;
  domain: string | null;
  description: string | null;
};

type SerpResult = { keyword: string; ok: true; items: SerpItem[] } | { keyword: string; ok: false; error: string };

export type SavedKeyword = {
  keyword: string;
  searchVolume: number | null;
  keywordDifficulty: number | null;
  cpc: number | null;
  tags: { name: string }[];
};

type ApiErrorBody = { error?: { code?: string; message?: string } };

export class ConquerorError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ConquerorError";
  }
}

export function serverUrl(): string {
  const { baseUrl } = getPreferenceValues<Preferences>();
  const trimmed = (baseUrl ?? "").trim().replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : DEFAULT_SERVER_URL;
}

async function request<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const response = await fetch(`${serverUrl()}/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(withoutEmpty(body)) : undefined,
  });
  const text = await response.text();
  const data: unknown = text.length > 0 ? safeJson(text) : undefined;
  if (!response.ok) {
    const error = (data as ApiErrorBody | undefined)?.error;
    throw new ConquerorError(errorMessage(response.status, error?.message), response.status, error?.code);
  }
  return data as T;
}

function errorMessage(status: number, message: string | undefined): string {
  if (status === 401) {
    return "Your Conqueror API key was rejected. Check it in the extension preferences.";
  }
  return message ?? `Conqueror returned an error (HTTP ${status}).`;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function withoutEmpty(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  );
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function projectPath(projectId: string, suffix: string): string {
  return `/projects/${encodeURIComponent(projectId)}${suffix}`;
}

function firstOk<T extends { ok: boolean }>(results: T[]): Extract<T, { ok: true }> {
  const failed = results.find((result) => !result.ok) as { error?: string } | undefined;
  const ok = results.find((result) => result.ok);
  if (!ok) {
    throw new Error(failed?.error ?? "Conqueror returned no results.");
  }
  return ok as Extract<T, { ok: true }>;
}

export async function listProjects(): Promise<Project[]> {
  const { projects } = await request<{ projects: Project[] }>("GET", "/projects");
  return projects;
}

export async function researchKeywords(projectId: string, seeds: string[]): Promise<SeedResult[]> {
  const { results } = await request<{ results: SeedResult[] }>("POST", projectPath(projectId, "/keywords/research"), {
    seeds: seeds.map((seed) => ({ seed })),
  });
  return results;
}

export async function researchKeyword(projectId: string, seed: string): Promise<ResearchRow[]> {
  return firstOk(await researchKeywords(projectId, [seed])).rows;
}

export type KeywordMetrics = {
  keyword: string;
  search_volume: number | null;
  keyword_difficulty: number | null;
  cpc: number | null;
  competition: number | null;
  main_intent: string | null;
};

export async function getKeywordMetrics(
  projectId: string,
  keywords: string[],
): Promise<{ keywords: KeywordMetrics[] }> {
  return request("POST", projectPath(projectId, "/keywords/metrics"), { keywords });
}

export async function getSerpResults(projectId: string, keywords: string[]): Promise<SerpResult[]> {
  const { results } = await request<{ results: SerpResult[] }>("POST", projectPath(projectId, "/serp"), {
    queries: keywords.map((keyword) => ({ keyword })),
  });
  return results;
}

export async function getSerp(projectId: string, keyword: string): Promise<SerpItem[]> {
  return firstOk(await getSerpResults(projectId, [keyword])).items;
}

export async function getDomainOverview(projectId: string, domain: string): Promise<DomainOverview> {
  return request("POST", projectPath(projectId, "/domain/overview"), { domain });
}

export async function getRankedKeywords(
  projectId: string,
  target: string,
  limit = 50,
): Promise<{ keywords: RankedKeyword[]; totalCount: number | null }> {
  const response = await request<{ keywords: unknown[]; totalCount: number | null }>(
    "POST",
    projectPath(projectId, "/domain/ranked-keywords"),
    { target, limit },
  );
  return { keywords: response.keywords.map(toRankedKeyword), totalCount: response.totalCount };
}

function toRankedKeyword(item: unknown): RankedKeyword {
  return {
    keyword: asString(readPath(item, "keyword_data", "keyword") ?? readPath(item, "keyword")) ?? "",
    rank: asNumber(
      readPath(item, "ranked_serp_element", "serp_item", "rank_absolute") ??
        readPath(item, "ranked_serp_element", "rank_absolute") ??
        readPath(item, "rank_absolute"),
    ),
    volume: asNumber(readPath(item, "keyword_data", "keyword_info", "search_volume")),
    cpc: asNumber(readPath(item, "keyword_data", "keyword_info", "cpc")),
    url: asString(
      readPath(item, "ranked_serp_element", "serp_item", "url") ?? readPath(item, "ranked_serp_element", "url"),
    ),
  };
}

export type BacklinksSummary = {
  backlinks: number | null;
  referringDomains: number | null;
  referringPages: number | null;
  rank: number | null;
};

export type ReferringDomain = {
  domain: string;
  backlinks: number | null;
  referringPages: number | null;
  rank: number | null;
};

export async function getBacklinksOverview(
  projectId: string,
  target: string,
): Promise<{ summary: BacklinksSummary; referringDomains: ReferringDomain[] }> {
  const response = await request<{ overview: unknown; referringDomains: unknown }>(
    "POST",
    projectPath(projectId, "/backlinks/overview"),
    { target },
  );
  const summary = readPath(response.overview, "overview", "summary");
  const rows = readPath(response.referringDomains, "rows");
  return {
    summary: {
      backlinks: asNumber(readPath(summary, "backlinks")),
      referringDomains: asNumber(readPath(summary, "referringDomains")),
      referringPages: asNumber(readPath(summary, "referringPages")),
      rank: asNumber(readPath(summary, "rank")),
    },
    referringDomains: (Array.isArray(rows) ? rows : []).map((row) => ({
      domain: asString(readPath(row, "domain")) ?? "",
      backlinks: asNumber(readPath(row, "backlinks")),
      referringPages: asNumber(readPath(row, "referringPages")),
      rank: asNumber(readPath(row, "rank")),
    })),
  };
}

export type AiSearchVisibility = {
  query: string;
  detectedTargetType: string;
  resolvedTarget: string;
  hasData: boolean;
  totalMentions: number | null;
  totalAiSearchVolume: number | null;
  perPlatform: { platform: string; status: string; mentions: number | null; aiSearchVolume: number | null }[];
  shareOfVoice?: {
    platforms: string[];
    entries: { label: string; isTarget: boolean; mentions: number | null; sharePct: number | null }[];
  } | null;
};

export async function getAiSearchVisibility(
  projectId: string,
  query: string,
  competitors?: string[],
): Promise<AiSearchVisibility> {
  return request("POST", projectPath(projectId, "/ai-search/visibility"), {
    query,
    competitors: competitors && competitors.length > 0 ? competitors : undefined,
  });
}

export async function listSavedKeywords(
  projectId: string,
  options: { search?: string; tags?: string[]; limit?: number } = {},
): Promise<{ rows: SavedKeyword[]; totalCount: number }> {
  const params = new URLSearchParams();
  if (options.search) params.set("search", options.search);
  if (options.tags && options.tags.length > 0) params.set("tags", options.tags.join(","));
  params.set("limit", String(options.limit ?? 250));
  return request("GET", `${projectPath(projectId, "/keywords")}?${params.toString()}`);
}

export async function saveKeywords(
  projectId: string,
  keywords: string[],
  tags?: string[],
): Promise<{ savedCount: number; keywords: string[] }> {
  return request("POST", projectPath(projectId, "/keywords"), {
    keywords,
    tags: tags && tags.length > 0 ? tags : undefined,
  });
}
