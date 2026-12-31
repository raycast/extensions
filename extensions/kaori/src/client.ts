import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isSearchMode, parseDisplayItems, type DisplayItem, type SearchMode } from "./contract/search-client";
import { DEFAULT_INBOX_PATH } from "./contract/local";
import { boundedUncacheableQuery, normalizeQuery, scrubTelemetryQuery } from "./contract/query";

export const DEFAULT_API_URL = "https://kaori.byungi.dev";
export const DEBOUNCE_MS = 250;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const HOME_TTL_MS = 60 * 60 * 1000;

export interface SearchSection {
  title: string;
  items: DisplayItem[];
}

export interface SearchPayload {
  query: string;
  mode: SearchMode;
  sections: SearchSection[];
  /** Cursor for the following page, absent at the end of the list. */
  next?: string;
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
  sections: SearchSection[];
  next?: string;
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
    return {
      expiresAt: parsed.expiresAt,
      mode: parsed.mode,
      sections: parseSections(parsed.sections),
      next: parseNext(parsed.next),
    };
  } catch {
    cache.remove(key);
    return null;
  }
}

function parseSections(value: unknown): SearchSection[] {
  if (!Array.isArray(value)) throw new Error("Invalid search response");
  return value.map((section) => {
    if (typeof section?.title !== "string") throw new Error("Invalid search response");
    return { title: section.title, items: parseDisplayItems(section.items) };
  });
}

const parseNext = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/** Join pages by section title. A catalog update between pages can repeat a face, so keep its first place. */
export function joinPages(pages: readonly { sections: SearchSection[] }[]): SearchSection[] {
  const seen = new Set<string>();
  const joined = new Map<string, DisplayItem[]>();
  for (const { title, items } of pages.flatMap((page) => page.sections)) {
    const list = joined.get(title) ?? [];
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      list.push(item);
    }
    joined.set(title, list);
  }
  return [...joined].map(([title, items]) => ({ title, items }));
}

export async function fetchSearch(opts: {
  baseUrl?: string;
  rawQuery: string;
  cursor?: string;
  lang: string;
  locale?: string;
  cache: CacheLike;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): Promise<SearchPayload> {
  const { cache, cursor, signal, fetchImpl = fetch, now = Date.now } = opts;
  const baseUrl = resolveApiUrl(opts.baseUrl);
  const lang = opts.lang || "auto";
  const locale = opts.locale ?? Intl.DateTimeFormat().resolvedOptions().locale;
  const q = normalizeQuery(opts.rawQuery);
  const safe = q === "" || scrubTelemetryQuery(opts.rawQuery) !== null;
  const key = `kaori:v3:${baseUrl}:${lang}:${locale}:${cursor ?? ""}:${q}`;

  if (safe) {
    const hit = readCached(cache, key, now());
    if (hit) return { query: q, mode: hit.mode, sections: hit.sections, next: hit.next, fromCache: true };
  }

  // Forward rawQuery when scrub fails so the Worker applies its identical PII/obfuscation short-circuit.
  const params = new URLSearchParams({ q: safe ? q : boundedUncacheableQuery(opts.rawQuery), lang, locale });
  if (cursor) params.set("cursor", cursor);
  const res = await fetchImpl(`${baseUrl}/v1/raycast?${params}`, {
    signal,
    redirect: "error",
    headers: { DNT: "1", "X-Kaori-Client": "raycast" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { mode?: unknown; sections?: unknown; next?: unknown };
  if (!isSearchMode(body.mode)) throw new Error("Invalid search mode");
  const { mode } = body;
  const sections = parseSections(body.sections);
  const next = parseNext(body.next);
  signal?.throwIfAborted();
  const noStore = res.headers.get("Cache-Control")?.toLowerCase().includes("no-store");
  if (safe && mode !== "lexical-fallback" && !noStore) {
    const expiresAt = now() + (q ? CACHE_TTL_MS : HOME_TTL_MS);
    cache.set(key, JSON.stringify({ expiresAt, mode, sections, next } satisfies StoredEntry));
  }
  return { query: q, mode, sections, next, fromCache: false };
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
