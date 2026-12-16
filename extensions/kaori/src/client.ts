import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  isSearchMode,
  parseDisplayItems,
  requestSearch,
  type DisplayItem,
  type SearchMode,
} from "./contract/search-client";
import { DEFAULT_INBOX_PATH } from "./contract/local";
import { boundedUncacheableQuery, normalizeQuery, scrubTelemetryQuery } from "./contract/query";

export const DEFAULT_API_URL = "https://kaori.byungi.dev";
export const DEBOUNCE_MS = 250;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const SEARCH_LIMIT = 16;
const MEME_LIMIT = 3;
const HOME_TTL_MS = 60 * 60 * 1000;

export interface SearchPayload {
  query: string;
  mode: SearchMode;
  items: DisplayItem[];
  fromCache: boolean;
}

export interface CacheLike {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): boolean;
}

interface StoredEntry {
  expiresAt: number;
  mode: SearchMode;
  items: DisplayItem[];
}

export function resolveApiUrl(raw: string | undefined): string {
  const value = raw?.trim() || DEFAULT_API_URL;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !/^https?:\/\/[^/]/i.test(value) || url.username || url.password || /[?#\\\s]/.test(value)) {
    throw new Error("Set API Base URL to an HTTP(S) address without credentials, a query or a fragment.");
  }
  if (url.hostname === "kaori.spanby.workers.dev") return DEFAULT_API_URL;
  return url.href.replace(/\/+$/, "");
}

export function readCached(cache: CacheLike, key: string, now = Date.now()): StoredEntry | null {
  const raw = cache.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredEntry>;
    if (typeof parsed.expiresAt !== "number" || parsed.expiresAt <= now || !isSearchMode(parsed.mode)) {
      cache.remove(key);
      return null;
    }
    return { expiresAt: parsed.expiresAt, mode: parsed.mode, items: parseDisplayItems(parsed.items) };
  } catch {
    cache.remove(key);
    return null;
  }
}

export async function fetchSearch(opts: {
  baseUrl?: string;
  rawQuery: string;
  lang: string;
  locale?: string;
  limit?: number;
  cache: CacheLike;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): Promise<SearchPayload> {
  const now = opts.now ?? Date.now;
  const limit = opts.limit ?? SEARCH_LIMIT;
  const baseUrl = resolveApiUrl(opts.baseUrl);
  const lang = opts.lang || "auto";
  const locale = opts.locale ?? Intl.DateTimeFormat().resolvedOptions().locale;
  const q = normalizeQuery(opts.rawQuery);
  const safe = q === "" || scrubTelemetryQuery(opts.rawQuery) !== null;
  const key = `kaori:${q ? "v2" : "home"}:${baseUrl}:${lang}:${locale}:${limit}:${q}`;

  if (safe) {
    const hit = readCached(opts.cache, key, now());
    if (hit) return { query: q, mode: hit.mode, items: hit.items, fromCache: true };
  }

  // Forward rawQuery when scrub fails so the Worker applies its identical PII/obfuscation short-circuit.
  const wireQuery = safe ? q : boundedUncacheableQuery(opts.rawQuery);
  const options = { ...opts, baseUrl, locale, doNotTrack: true };
  // A release can fill the entire home feed. Fetch a short preview alongside the regular picks.
  const [results, preview] = await Promise.all([
    requestSearch(wireQuery, lang, limit, options),
    q
      ? undefined
      : requestSearch("", lang, MEME_LIMIT, {
          ...options,
          home: true,
          signal: AbortSignal.any([...(opts.signal ? [opts.signal] : []), AbortSignal.timeout(1500)]),
        }).catch(() => undefined),
  ]);
  opts.signal?.throwIfAborted();
  const { mode } = results;
  // The home endpoint fills unused slots with ordinary picks. Only named memes belong at the top.
  const recent = preview?.items.filter((item) => item.meme).slice(0, MEME_LIMIT) ?? [];
  const items = recent.length
    ? [
        ...recent,
        ...results.items.filter((item) => !recent.some((m) => m.id === item.id || m.text === item.text)),
      ].slice(0, limit)
    : results.items;
  if (safe && results.cacheable && (q || preview?.cacheable)) {
    const expiresAt = now() + (q ? CACHE_TTL_MS : HOME_TTL_MS);
    opts.cache.set(key, JSON.stringify({ expiresAt, mode, items } satisfies StoredEntry));
  }
  return { query: q, mode, items, fromCache: false };
}

export function resolveInboxPath(targetPath?: string): string {
  const file = targetPath?.trim();
  if (!file) return DEFAULT_INBOX_PATH;
  if (file.startsWith("~/")) return path.join(os.homedir(), file.slice(2));
  if (!path.isAbsolute(file)) throw new Error("Use an absolute path or ~/ for the inbox file.");
  return file;
}

export type InboxEntry = { query: string; text?: string; note?: string };

/** Append one candidate or missing-query note as JSONL for local review. */
export function appendInboxEntry(
  targetPath: string | undefined,
  entry: InboxEntry,
  opts: { now?: () => Date } = {},
): string {
  const filePath = resolveInboxPath(targetPath);
  const record = {
    ts: (opts.now?.() ?? new Date()).toISOString(),
    source: "raycast",
    query: entry.query.trim(),
    ...(entry.text?.trim() ? { text: entry.text.trim() } : {}),
    ...(entry.note?.trim() ? { note: entry.note.trim() } : {}),
  };
  if (!record.query && !record.text) throw new Error("Enter a query or kaomoji before saving to inbox.");
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.appendFileSync(filePath, JSON.stringify(record) + "\n", { mode: 0o600 });
  return filePath;
}
