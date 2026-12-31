import { exec, runtime, WebRouterError } from "./runtime";
import { buildSearchArgs } from "./search-args";

export { WebRouterError } from "./runtime";
export { parseDomains } from "./search-args";

const TIMEOUT_MS = 90_000;

export interface SearchResult {
  url: string;
  title: string;
  description?: string | null;
  published_date?: string | null;
}

export interface SearchResponse {
  provider: string;
  query: string;
  results: SearchResult[];
}

export interface PageDocument {
  url: string;
  title?: string | null;
  content: string;
}

export interface ExtractResponse {
  provider: string;
  documents: PageDocument[];
  failures?: { url: string; error?: string }[];
}

async function run<T>(args: string[], signal?: AbortSignal): Promise<T> {
  const { executable, env } = await runtime();
  const stdout = await exec(executable, args, env, TIMEOUT_MS, signal);
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new WebRouterError("WebRouter returned output that is not JSON.");
  }
}

export function search(
  query: string,
  limit: number,
  options?: { domain?: string; signal?: AbortSignal },
): Promise<SearchResponse> {
  return run<SearchResponse>(buildSearchArgs(query, limit, options?.domain), options?.signal);
}

export async function readPage(url: string, signal?: AbortSignal): Promise<PageDocument & { provider: string }> {
  const response = await run<ExtractResponse>(["extract", url, "--format", "markdown"], signal);
  const document = response.documents[0];
  if (!document?.content) {
    const reason = response.failures?.[0]?.error;
    throw new WebRouterError(reason ? `Could not read ${url}: ${reason}` : `Could not read ${url}.`);
  }
  return { ...document, provider: response.provider };
}

export function normalizeUrl(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
