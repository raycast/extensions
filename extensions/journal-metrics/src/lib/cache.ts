import { environment } from "@raycast/api";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { normalizeJournal, type JournalSearchResult, type JournalSource } from "./openalex.ts";

export const JOURNAL_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SEARCH_CACHE_TTL_MS = 60 * 60 * 1000;

const CACHE_DIRECTORY = path.join(environment.supportPath, "cache");
const JOURNAL_PREFIX = "journal-";
const SEARCH_PREFIX = "search-";
const CACHE_SUFFIX = ".json";

interface CacheEnvelope {
  storedAt: number;
  value: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isCacheEnvelope(value: unknown): value is CacheEnvelope {
  const record = asRecord(value);
  return (
    record !== null && typeof record.storedAt === "number" && Number.isFinite(record.storedAt) && "value" in record
  );
}

async function removeFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch {
    // Best effort cleanup only.
  }
}

async function readEnvelope(filePath: string, ttlMs: number, now: number): Promise<unknown | undefined> {
  let text: string;
  try {
    text = await fs.readFile(filePath, "utf8");
  } catch {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(text);
    if (!isCacheEnvelope(parsed)) {
      await removeFile(filePath);
      return undefined;
    }
    const age = now - parsed.storedAt;
    if (age < 0 || age >= ttlMs) {
      await removeFile(filePath);
      return undefined;
    }
    return parsed.value;
  } catch {
    // A corrupt entry is treated as a cache miss and removed.
    await removeFile(filePath);
    return undefined;
  }
}

async function writeEnvelope(key: string, value: unknown): Promise<void> {
  const filePath = path.join(CACHE_DIRECTORY, `${key}${CACHE_SUFFIX}`);
  const tempPath = path.join(CACHE_DIRECTORY, `.${key}.${process.pid}.${Date.now()}.tmp`);
  try {
    await fs.mkdir(CACHE_DIRECTORY, { recursive: true });
    const envelope: CacheEnvelope = { storedAt: Date.now(), value };
    await fs.writeFile(tempPath, JSON.stringify(envelope), "utf8");
    await fs.rename(tempPath, filePath);
  } catch {
    // Caching is best effort: a read-only or full disk must never break a lookup.
    await removeFile(tempPath);
  }
}

function journalCacheKey(issn: string): string | null {
  const compact = issn.toUpperCase().replace(/[^0-9X]/g, "");
  if (!/^\d{7}[\dX]$/.test(compact)) return null;
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

async function readJournalFile(key: string, now: number): Promise<JournalSource | undefined> {
  const filePath = path.join(CACHE_DIRECTORY, `${JOURNAL_PREFIX}${key}${CACHE_SUFFIX}`);
  const value = await readEnvelope(filePath, JOURNAL_CACHE_TTL_MS, now);
  if (value === undefined) return undefined;
  return normalizeJournal(value, "full") ?? undefined;
}

/**
 * Looks up a cached journal by any of its ISSNs. Journals are stored under their
 * ISSN-L, so a miss on the direct key scans entries for a matching print or
 * electronic ISSN.
 */
export async function readJournalCache(issn: string, now = Date.now()): Promise<JournalSource | undefined> {
  const key = journalCacheKey(issn);
  if (!key) return undefined;

  const direct = await readJournalFile(key, now);
  if (direct) return direct;

  let entries: string[];
  try {
    entries = await fs.readdir(CACHE_DIRECTORY);
  } catch {
    return undefined;
  }

  for (const entry of entries) {
    if (!entry.startsWith(JOURNAL_PREFIX) || !entry.endsWith(CACHE_SUFFIX)) continue;
    const entryKey = entry.slice(JOURNAL_PREFIX.length, -CACHE_SUFFIX.length);
    if (entryKey === key) continue;
    const journal = await readJournalFile(entryKey, now);
    if (journal && (journal.issnL === key || journal.issns.includes(key))) return journal;
  }
  return undefined;
}

/** Removes expired or unreadable entries so caches written by typing do not grow without bound. */
async function pruneExpiredEntries(prefix: string, ttlMs: number, now: number): Promise<void> {
  let entries: string[];
  try {
    entries = await fs.readdir(CACHE_DIRECTORY);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.startsWith(prefix) || !entry.endsWith(CACHE_SUFFIX)) continue;
    await readEnvelope(path.join(CACHE_DIRECTORY, entry), ttlMs, now);
  }
}

const PRUNE_INTERVAL_MS = 10 * 60 * 1000;
let lastPruneAt = 0;

/** Prunes expired entries in the background, at most once per interval, without slowing down writes. */
function schedulePrune(now: number): void {
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  void Promise.all([
    pruneExpiredEntries(JOURNAL_PREFIX, JOURNAL_CACHE_TTL_MS, now),
    pruneExpiredEntries(SEARCH_PREFIX, SEARCH_CACHE_TTL_MS, now),
  ]).catch(() => undefined);
}

export async function writeJournalCache(source: JournalSource): Promise<void> {
  const primary = source.issnL ?? source.issns[0];
  if (!primary) return;
  const key = journalCacheKey(primary);
  if (!key) return;
  await writeEnvelope(`${JOURNAL_PREFIX}${key}`, source.raw);
  schedulePrune(Date.now());
}

export function normalizeSearchQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ");
}

function searchCacheKey(query: string): string {
  const hash = createHash("sha256").update(normalizeSearchQuery(query).toLowerCase()).digest("hex").slice(0, 32);
  return `${SEARCH_PREFIX}${hash}`;
}

export async function readSearchCache(query: string, now = Date.now()): Promise<JournalSearchResult | undefined> {
  const filePath = path.join(CACHE_DIRECTORY, `${searchCacheKey(query)}${CACHE_SUFFIX}`);
  const value = await readEnvelope(filePath, SEARCH_CACHE_TTL_MS, now);
  const record = asRecord(value);
  if (!record || !Array.isArray(record.results)) return undefined;

  const results: JournalSource[] = [];
  for (const item of record.results) {
    const journal = normalizeJournal(item, "summary");
    if (journal) results.push(journal);
  }
  const total = typeof record.total === "number" && Number.isFinite(record.total) ? record.total : results.length;
  return { total, results };
}

export async function writeSearchCache(query: string, result: JournalSearchResult): Promise<void> {
  await writeEnvelope(searchCacheKey(query), {
    total: result.total,
    results: result.results.map((journal) => journal.raw),
  });
  schedulePrune(Date.now());
}

/** Drops a cached search result so an explicit retry asks OpenAlex again. */
export async function clearSearchCacheEntry(query: string): Promise<void> {
  await removeFile(path.join(CACHE_DIRECTORY, `${searchCacheKey(query)}${CACHE_SUFFIX}`));
}
