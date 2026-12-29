// Client for The Launch Directory network's public, read-only MCP endpoint.
// Plain JSON-RPC over HTTPS: no key, no account, nothing is submitted or charged.

export const ENDPOINT = "https://thelaunchdirectory.com/mcp/network";

/** A stalled connection ends here, so no loading state or toast spins forever. */
export const TIMEOUT_MS = 20_000;

export type Sort = "relevance" | "newest" | "votes";

export interface FoundOn {
  site: string;
  site_name: string;
  url: string;
  votes: number;
}

export interface Launch {
  name: string;
  tagline: string | null;
  website: string | null;
  domain: string | null;
  found_on: FoundOn[];
}

export interface NetworkSite {
  key: string;
  name: string;
  url: string;
  tagline: string | null;
  live_listings: number;
  submit: string;
  api_docs?: string;
}

export interface PlannedSite {
  site: string;
  name: string;
  submit_page: string;
  pricing?: string;
}

export interface Plan {
  url: string;
  sites: PlannedSite[];
  how?: string;
}

export class NetworkError extends Error {}

export type Fetcher = (
  input: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

let nextId = 1;

export async function callTool<T>(name: string, args: Record<string, unknown>, fetcher: Fetcher = fetch): Promise<T> {
  let res;
  try {
    res = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new NetworkError("The Launch Directory took too long to answer. Try again in a minute.");
    }
    throw new NetworkError("The Launch Directory could not be reached. Check your connection and try again.");
  }
  if (!res.ok) {
    throw new NetworkError(`The Launch Directory answered with HTTP ${res.status}. Try again in a minute.`);
  }
  const body = (await res.json()) as {
    error?: { message?: string };
    result?: { isError?: boolean; structuredContent?: unknown };
  };
  if (body.error) {
    throw new NetworkError(body.error.message || "The request was refused.");
  }
  const content = body.result?.structuredContent as { error?: { message?: string } } | undefined;
  if (body.result?.isError || content?.error) {
    throw new NetworkError(content?.error?.message || "The request was refused.");
  }
  if (content === undefined || content === null) {
    throw new NetworkError("The Launch Directory sent an answer this extension does not understand.");
  }
  return content as T;
}

export interface SearchResult {
  items: Launch[];
  sites_searched: number;
}

export async function searchLaunches(q: string, sort: Sort, sites: string[] = [], fetcher?: Fetcher) {
  const args: Record<string, unknown> = { q: q.trim().slice(0, 200), sort, limit: 50 };
  if (sites.length) args.sites = sites;
  return callTool<SearchResult>("search_network", args, fetcher);
}

export async function listSites(fetcher?: Fetcher) {
  const out = await callTool<{ sites: NetworkSite[] }>("list_network_sites", {}, fetcher);
  return out.sites;
}

export async function planLaunch(url: string, sites: string[], fetcher?: Fetcher) {
  return callTool<Plan>("plan_network_submission", { url: url.trim(), sites: sites.length ? sites : ["all"] }, fetcher);
}

/** Listing text is written by makers: escape it so it renders as text, never as a link or image. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]()#!<>]/g, (c) => `\\${c}`);
}

export function totalVotes(launch: Launch): number {
  return launch.found_on.reduce((sum, f) => sum + (f.votes || 0), 0);
}

export function productUrl(launch: Launch): string | undefined {
  if (launch.website) return launch.website;
  return launch.domain ? `https://${launch.domain}` : undefined;
}

export function normalizeProductUrl(input: string): string | undefined {
  const raw = input.trim();
  if (!raw) return undefined;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes(".") ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
