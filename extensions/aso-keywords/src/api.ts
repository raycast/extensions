import { createHash } from "node:crypto";
import { Cache } from "@raycast/api";

const cache = new Cache();
const HOUR = 3_600_000;

async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const id = createHash("sha256").update(key).digest("hex");
  const hit = cache.get(id);
  if (hit) {
    try {
      const { at, value } = JSON.parse(hit) as { at: number; value: T };
      if (Date.now() - at < ttl) return value;
    } catch {
      cache.remove(id);
    }
  }
  const value = await load();
  cache.set(id, JSON.stringify({ at: Date.now(), value }));
  return value;
}

type ToolReply = {
  result?: { isError?: boolean; content?: { text?: string }[]; structuredContent?: unknown };
  error?: { message?: string };
};

/** Calls a tool of the public Sextanta ASO server. No account and no key. */
async function callTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch("https://api.sextanta.com/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal: AbortSignal.timeout(45_000),
  });
  const reply = (await response.json().catch(() => ({}))) as ToolReply;
  if (reply.error) throw new Error(reply.error.message ?? "The server refused the request.");
  if (reply.result?.isError) throw new Error(reply.result.content?.[0]?.text ?? "The server refused the request.");
  if (!reply.result?.structuredContent) throw new Error(`The server did not answer (HTTP ${response.status}).`);
  return reply.result.structuredContent as T;
}

export type Popularity = { keyword: string; estimate: number | null; approximate?: boolean };

export function parseKeywords(text: string): string[] {
  const terms = text.split(/[,\n]/).map((t) => t.replace(/\s+/g, " ").trim().toLowerCase());
  return [...new Set(terms.filter((t) => t && t.length <= 100))];
}

export async function keywordPopularity(terms: string[], country: string): Promise<Popularity[]> {
  const key = `pop:${country}:${[...terms].sort().join(",")}`;
  const load = async () =>
    (await callTool<{ results: Popularity[] }>("keyword_popularity", { keywords: terms, storefront: country })).results;
  const rows = await cached(key, 12 * HOUR, async () => {
    const fresh = await load();
    // A null means "no estimate right now", so it must not stay in the cache for hours.
    if (fresh.some((r) => r.estimate === null)) throw new Incomplete(fresh);
    return fresh;
  }).catch((e) => {
    if (e instanceof Incomplete) return e.rows;
    throw e;
  });
  return [...rows].sort((a, b) => (b.estimate ?? -1) - (a.estimate ?? -1));
}

class Incomplete extends Error {
  constructor(readonly rows: Popularity[]) {
    super("incomplete");
  }
}

export type App = {
  trackId: number;
  trackName: string;
  artistName: string;
  artworkUrl100?: string;
  trackViewUrl: string;
  averageUserRating?: number;
  userRatingCount?: number;
};

/** App Store search through Apple's public iTunes Search API, straight from this computer. */
export function searchApps(term: string, country: string): Promise<App[]> {
  return cached(`search:${country}:${term.toLowerCase()}`, HOUR, async () => {
    const query = new URLSearchParams({ term, country, entity: "software", limit: "200" });
    const response = await fetch(`https://itunes.apple.com/search?${query}`, { signal: AbortSignal.timeout(20_000) });
    if (response.status === 403 || response.status === 429)
      throw new Error("Apple limits how often search can be used. Try again in a minute.");
    if (!response.ok) throw new Error(`App Store search did not answer (HTTP ${response.status}).`);
    const { results = [] } = (await response.json()) as { results?: App[] };
    return results.map((a) => ({
      trackId: a.trackId,
      trackName: a.trackName,
      artistName: a.artistName,
      artworkUrl100: a.artworkUrl100,
      trackViewUrl: a.trackViewUrl,
      averageUserRating: a.averageUserRating,
      userRatingCount: a.userRatingCount,
    }));
  });
}

/** Position (from 0) of an app given by ID, App Store link, or name; -1 if it is not in the list. */
export function findApp(apps: App[], wanted: string): number {
  const text = wanted.trim().toLowerCase();
  const id = text.match(/\/id(\d{5,11})/)?.[1] ?? text.match(/^(?:id)?(\d{5,11})$/)?.[1];
  if (id) return apps.findIndex((a) => String(a.trackId) === id);
  const name = (a: App) => a.trackName.toLowerCase();
  for (const test of [
    (a: App) => name(a) === text,
    (a: App) => name(a).startsWith(text),
    (a: App) => name(a).includes(text),
  ]) {
    const i = apps.findIndex(test);
    if (i >= 0) return i;
  }
  return -1;
}

export type MetadataReport = {
  lengths: Record<"title" | "subtitle" | "keywords", number>;
  limits: Record<"title" | "subtitle" | "keywords", number>;
  issues: { field: string; detail: string }[];
  notes: string[];
  cleanedKeywords: string;
  charactersFreed: number;
  appReviewRisks: { field: string; found: string; why: string; guideline: string }[];
};

export const checkMetadata = (fields: { title: string; subtitle: string; keywords: string }, country: string) =>
  callTool<MetadataReport>("check_metadata", { ...fields, storefront: country });
