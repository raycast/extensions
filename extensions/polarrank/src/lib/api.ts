import { getPreferenceValues } from "@raycast/api";
import { useFetch } from "@raycast/utils";

export const API_BASE = "https://polarrank.ai/api/v1";
export const APP_BASE = "https://polarrank.ai/app";

export type Site = {
  id: string;
  name?: string;
  url?: string;
  paused?: boolean;
};

export type Article = {
  id: string;
  site_id: string;
  keyword?: string;
  title?: string;
  status?: string;
  progress?: string;
  error?: string;
  meta_title?: string;
  meta_description?: string;
  scheduled_for?: string;
  published_at?: string;
  created_at?: string;
  word_count?: number;
  tags?: string[];
};

export type Publication = {
  integration?: string;
  kind?: string;
  status?: string;
  url?: string;
  error?: string;
};

type Envelope<T> = { ok: true; data: T } | { ok: false; error?: string };

function headers(): Record<string, string> {
  const { apiKey } = getPreferenceValues<Preferences>();
  return { Authorization: `Bearer ${apiKey.trim()}`, "Content-Type": "application/json" };
}

async function parse<T>(response: Response): Promise<T> {
  let body: Envelope<T> | undefined;
  try {
    body = (await response.json()) as Envelope<T>;
  } catch {
    throw new Error(`Polar Rank returned HTTP ${response.status}`);
  }
  if (!body.ok) {
    throw new Error(body.error || `Polar Rank returned HTTP ${response.status}`);
  }
  return body.data;
}

export function siteLabel(site: Site): string {
  return site.name || site.url || site.id;
}

export function articleAppUrl(article: Pick<Article, "id" | "site_id">): string {
  return `${APP_BASE}/s/${article.site_id}/articles/${article.id}`;
}

export function useSites() {
  return useFetch<{ sites: Site[] }, { sites: Site[] }, Site[]>(`${API_BASE}/sites`, {
    headers: headers(),
    parseResponse: parse,
    mapResult: (data) => ({ data: data.sites ?? [] }),
    initialData: [],
    keepPreviousData: true,
  });
}

export function useArticles(siteId: string | undefined) {
  return useFetch<{ articles: Article[] }, Article[], Article[]>(`${API_BASE}/sites/${siteId}/articles`, {
    headers: headers(),
    parseResponse: parse,
    mapResult: (data) => ({ data: data.articles ?? [] }),
    initialData: [],
    keepPreviousData: false,
    execute: Boolean(siteId),
  });
}

export function useArticle(articleId: string) {
  return useFetch<{ article: Article; publications?: Publication[] }>(`${API_BASE}/articles/${articleId}`, {
    headers: headers(),
    parseResponse: parse,
  });
}

export async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  return parse<T>(response);
}
