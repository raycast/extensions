import { Cache, getPreferenceValues } from "@raycast/api";
import { createHash } from "crypto";
import { TweekCalendar, TweekCustomColor, TweekTask } from "../types";

export const TASK_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SESSION_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours for calendars & colors

interface CacheEnvelope<T> {
  timestamp: number;
  data: T;
}

const memoryStore = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<unknown>>();
let raycastCache: Cache | null = null;
let lastAccountHash: string | null = null;
const KEYS_INDEX_KEY = "__task_cache_keys__";
const ACTIVE_ACCOUNT_KEY = "__active_account_hash__";

const DATED_KEY_REGEX =
  /^tasks_(.+)_dated_(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;
const LIST_KEY_REGEX = /^tasks_(.+)_list_(.+)$/;

function getCacheInstance(): Cache | null {
  if (raycastCache) return raycastCache;
  try {
    raycastCache = new Cache({ namespace: "tweek-task-manager" });
    return raycastCache;
  } catch {
    return null;
  }
}

function getActiveAccountHash(): string {
  let apiKey = "";
  try {
    const prefs = getPreferenceValues<Preferences>();
    apiKey = prefs.apiKey?.trim() || "";
  } catch {
    apiKey = process.env.TWEEK_API_KEY?.trim() || "";
  }
  if (!apiKey) return "anon";
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

function clearAllCacheInternal(): void {
  memoryStore.clear();
  inFlightRequests.clear();
  const rc = getCacheInstance();
  if (rc) {
    try {
      rc.clear();
    } catch {
      const tracked = getTrackedRawKeys();
      for (const key of tracked) {
        rc.remove(key);
      }
      rc.remove(KEYS_INDEX_KEY);
    }
  }
}

/**
 * Ensures all cached entries belong to the currently configured API key.
 * If the API key changes, wipes all previously cached data so another
 * account's tasks, notes, checklists, or calendars are never returned.
 */
function ensureAccountScope(): string {
  const currentHash = getActiveAccountHash();
  const rc = getCacheInstance();
  const storedHash = rc ? rc.get(ACTIVE_ACCOUNT_KEY) : lastAccountHash;

  if (
    (lastAccountHash !== null && lastAccountHash !== currentHash) ||
    (storedHash !== undefined &&
      storedHash !== null &&
      storedHash !== currentHash)
  ) {
    clearAllCacheInternal();
  }

  lastAccountHash = currentHash;
  if (rc) {
    try {
      rc.set(ACTIVE_ACCOUNT_KEY, currentHash);
    } catch {
      // Ignore cache metadata write failure
    }
  }
  return currentHash;
}

function scopedKey(baseKey: string, accountHash: string): string {
  return `acct_${accountHash}_${baseKey}`;
}

function getAccountPrefix(accountHash: string): string {
  return `acct_${accountHash}_`;
}

function getTrackedRawKeys(): string[] {
  const rc = getCacheInstance();
  if (!rc) return Array.from(memoryStore.keys());
  try {
    const raw = rc.get(KEYS_INDEX_KEY);
    if (!raw) return Array.from(memoryStore.keys());
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return Array.from(memoryStore.keys());
  }
}

function trackRawKey(rawKey: string): void {
  const rc = getCacheInstance();
  if (!rc) return;
  try {
    const current = getTrackedRawKeys();
    if (!current.includes(rawKey)) {
      current.push(rawKey);
      rc.set(KEYS_INDEX_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore cache tracking failure
  }
}

function untrackRawKeys(removedKeys: Set<string>): void {
  const rc = getCacheInstance();
  if (!rc) return;
  try {
    const current = getTrackedRawKeys();
    const updated = current.filter((k) => !removedKeys.has(k));
    rc.set(KEYS_INDEX_KEY, JSON.stringify(updated));
  } catch {
    // Ignore cache index update failure
  }
}

function readRawCache<T>(baseKey: string): CacheEnvelope<T> | null {
  const accountHash = ensureAccountScope();
  const key = scopedKey(baseKey, accountHash);
  const rc = getCacheInstance();
  const raw = rc ? (rc.get(key) ?? memoryStore.get(key)) : memoryStore.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CacheEnvelope<T>;
  } catch {
    return null;
  }
}

function writeRawCache<T>(
  baseKey: string,
  data: T,
  timestamp = Date.now(),
): void {
  const accountHash = ensureAccountScope();
  const key = scopedKey(baseKey, accountHash);
  const envelope: CacheEnvelope<T> = {
    timestamp,
    data,
  };
  const serialized = JSON.stringify(envelope);
  memoryStore.set(key, serialized);
  const rc = getCacheInstance();
  if (rc) {
    rc.set(key, serialized);
    trackRawKey(key);
  }
}

/**
 * Deduplicates concurrent in-flight async requests for the same key within the
 * current process so parallel hooks/components share a single API call.
 */
export function dedupeInFlight<T>(
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  const accountHash = ensureAccountScope();
  const namespacedKey = scopedKey(key, accountHash);
  const existing = inFlightRequests.get(namespacedKey) as
    Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const promise = fetcher().finally(() => {
    inFlightRequests.delete(namespacedKey);
  });
  inFlightRequests.set(namespacedKey, promise);
  return promise;
}

export function getCachedCalendars(allowStale = false): TweekCalendar[] | null {
  const env = readRawCache<TweekCalendar[]>("calendars_session");
  if (!env) return null;
  if (!allowStale && Date.now() - env.timestamp > SESSION_CACHE_TTL_MS) {
    return null;
  }
  return env.data;
}

export function setCachedCalendars(calendars: TweekCalendar[]): void {
  writeRawCache("calendars_session", calendars);
}

export function getCachedColors(allowStale = false): TweekCustomColor[] | null {
  const env = readRawCache<TweekCustomColor[]>("colors_session");
  if (!env) return null;
  if (!allowStale && Date.now() - env.timestamp > SESSION_CACHE_TTL_MS) {
    return null;
  }
  return env.data;
}

export function setCachedColors(colors: TweekCustomColor[]): void {
  writeRawCache("colors_session", colors);
}

/**
 * Marks cached calendar and/or custom-color metadata as stale (timestamp = 0)
 * while keeping the data intact as an offline fallback snapshot.
 */
export function markSessionCacheStale(
  options: { calendars?: boolean; colors?: boolean } = {},
): void {
  const { calendars = true, colors = true } = options;
  const targets: string[] = [];
  if (calendars) targets.push("calendars_session");
  if (colors) targets.push("colors_session");

  for (const key of targets) {
    const env = readRawCache<unknown>(key);
    if (env) {
      writeRawCache(key, env.data, 0);
    }
  }
}

/**
 * Clears cached calendar and custom-color metadata from both memory and the
 * persistent Raycast cache for the active account.
 */
export function invalidateSessionCache(): void {
  const accountHash = ensureAccountScope();
  const sessionBaseKeys = ["calendars_session", "colors_session"];
  const removedKeys = new Set<string>();

  for (const baseKey of sessionBaseKeys) {
    const rawKey = scopedKey(baseKey, accountHash);
    memoryStore.delete(rawKey);
    removedKeys.add(rawKey);
  }

  const rc = getCacheInstance();
  if (rc) {
    for (const rawKey of removedKeys) {
      rc.remove(rawKey);
    }
    untrackRawKeys(removedKeys);
  }
}

export function getTaskCacheKey(calendarId: string, scope = "default"): string {
  return `tasks_${calendarId}_${scope}`;
}

export function getDatedTaskCacheKey(
  calendarId: string,
  dateFrom: string,
  dateTo: string,
): string {
  return `tasks_${calendarId}_dated_${dateFrom}_${dateTo}`;
}

export function getListTaskCacheKey(
  calendarId: string,
  listId: string,
): string {
  return `tasks_${calendarId}_list_${listId}`;
}

export function getCachedTasks(
  calendarId: string,
  scope = "default",
  allowStale = false,
): { tasks: TweekTask[]; isStale: boolean; updatedAt: number } | null {
  const key = getTaskCacheKey(calendarId, scope);
  const env = readRawCache<TweekTask[]>(key);
  if (!env) return null;
  const age = Date.now() - env.timestamp;
  const isStale = age > TASK_CACHE_TTL_MS;
  if (isStale && !allowStale) {
    return null;
  }
  return {
    tasks: env.data,
    isStale,
    updatedAt: env.timestamp,
  };
}

export function setCachedTasks(
  calendarId: string,
  tasks: TweekTask[],
  scope = "default",
): void {
  const key = getTaskCacheKey(calendarId, scope);
  writeRawCache(key, tasks);
}

function getAllMatchingTaskKeys(calendarId?: string): string[] {
  const accountHash = ensureAccountScope();
  const acctPrefix = getAccountPrefix(accountHash);
  const basePrefix = calendarId ? `tasks_${calendarId}_` : "tasks_";
  const allRawKeys = new Set<string>(getTrackedRawKeys());
  for (const k of memoryStore.keys()) {
    allRawKeys.add(k);
  }

  const matched: string[] = [];
  for (const rawKey of allRawKeys) {
    if (!rawKey.startsWith(acctPrefix)) continue;
    const baseKey = rawKey.slice(acctPrefix.length);
    if (baseKey.startsWith(basePrefix)) {
      matched.push(baseKey);
    }
  }
  return matched;
}

/**
 * Looks up cached dated tasks for `[dateFrom, dateTo]`.
 * Compares both the exact range entry and any covering cached range for the
 * same calendar and active account, preferring the newest fresh snapshot so an
 * explicit refresh of a wider window updates narrower queries immediately.
 */
export function getCachedDatedTasks(
  calendarId: string,
  dateFrom: string,
  dateTo: string,
  allowStale = false,
): { tasks: TweekTask[]; isStale: boolean; updatedAt: number } | null {
  const now = Date.now();
  const exactKey = getDatedTaskCacheKey(calendarId, dateFrom, dateTo);
  const prefix = `tasks_${calendarId}_dated_`;

  const candidateKeys = new Set<string>([exactKey]);
  for (const baseKey of getAllMatchingTaskKeys(calendarId)) {
    if (baseKey.startsWith(prefix)) {
      candidateKeys.add(baseKey);
    }
  }

  let bestFresh: {
    tasks: TweekTask[];
    updatedAt: number;
    isExact: boolean;
  } | null = null;
  let bestStale: {
    tasks: TweekTask[];
    updatedAt: number;
    isExact: boolean;
  } | null = null;

  for (const key of candidateKeys) {
    const isExact = key === exactKey;
    if (!isExact) {
      const match = DATED_KEY_REGEX.exec(key);
      if (!match) continue;
      const [, matchedCalId, cachedFrom, cachedTo] = match;
      if (matchedCalId !== calendarId) continue;
      if (cachedFrom > dateFrom || cachedTo < dateTo) continue;
    }

    const env = readRawCache<TweekTask[]>(key);
    if (!env) continue;
    const isStale = now - env.timestamp > TASK_CACHE_TTL_MS;
    const tasks = isExact
      ? env.data
      : env.data.filter(
          (t) => Boolean(t.date) && t.date! >= dateFrom && t.date! <= dateTo,
        );

    const isBetter = (
      current: { updatedAt: number; isExact: boolean } | null,
    ) =>
      !current ||
      env.timestamp > current.updatedAt ||
      (env.timestamp === current.updatedAt && isExact && !current.isExact);

    if (!isStale) {
      if (isBetter(bestFresh)) {
        bestFresh = { tasks, updatedAt: env.timestamp, isExact };
      }
    } else if (allowStale && isBetter(bestStale)) {
      bestStale = { tasks, updatedAt: env.timestamp, isExact };
    }
  }

  if (bestFresh) {
    return {
      tasks: bestFresh.tasks,
      isStale: false,
      updatedAt: bestFresh.updatedAt,
    };
  }

  if (allowStale && bestStale) {
    return {
      tasks: bestStale.tasks,
      isStale: true,
      updatedAt: bestStale.updatedAt,
    };
  }

  return null;
}

export function setCachedDatedTasks(
  calendarId: string,
  dateFrom: string,
  dateTo: string,
  tasks: TweekTask[],
): void {
  const key = getDatedTaskCacheKey(calendarId, dateFrom, dateTo);
  writeRawCache(key, tasks);
}

export function getCachedListTasks(
  calendarId: string,
  listId: string,
  allowStale = false,
): { tasks: TweekTask[]; isStale: boolean; updatedAt: number } | null {
  const key = getListTaskCacheKey(calendarId, listId);
  const env = readRawCache<TweekTask[]>(key);
  if (!env) return null;
  const isStale = Date.now() - env.timestamp > TASK_CACHE_TTL_MS;
  if (isStale && !allowStale) {
    return null;
  }
  return {
    tasks: env.data,
    isStale,
    updatedAt: env.timestamp,
  };
}

export function setCachedListTasks(
  calendarId: string,
  listId: string,
  tasks: TweekTask[],
): void {
  const key = getListTaskCacheKey(calendarId, listId);
  writeRawCache(key, tasks);
}

/**
 * Inserts or updates a task across all matching cached entries for its calendar
 * (handling moves between dated windows and someday lists) without triggering
 * any API read calls.
 */
export function upsertTaskInCache(calendarId: string, task: TweekTask): void {
  const keys = getAllMatchingTaskKeys(calendarId);
  for (const key of keys) {
    const env = readRawCache<TweekTask[]>(key);
    if (!env) continue;

    const datedMatch = DATED_KEY_REGEX.exec(key);
    if (datedMatch) {
      const [, , cachedFrom, cachedTo] = datedMatch;
      const belongsHere =
        Boolean(task.date) &&
        task.date! >= cachedFrom &&
        task.date! <= cachedTo;
      const idx = env.data.findIndex((t) => t.id === task.id);
      let nextData: TweekTask[] | null = null;
      if (belongsHere) {
        nextData =
          idx >= 0
            ? env.data.map((t, i) => (i === idx ? task : t))
            : [...env.data, task];
      } else if (idx >= 0) {
        nextData = env.data.filter((t) => t.id !== task.id);
      }
      if (nextData) {
        writeRawCache(key, nextData, env.timestamp);
      }
      continue;
    }

    const listMatch = LIST_KEY_REGEX.exec(key);
    if (listMatch) {
      const [, , cachedListId] = listMatch;
      const belongsHere = !task.date && task.listId === cachedListId;
      const idx = env.data.findIndex((t) => t.id === task.id);
      let nextData: TweekTask[] | null = null;
      if (belongsHere) {
        nextData =
          idx >= 0
            ? env.data.map((t, i) => (i === idx ? task : t))
            : [...env.data, task];
      } else if (idx >= 0) {
        nextData = env.data.filter((t) => t.id !== task.id);
      }
      if (nextData) {
        writeRawCache(key, nextData, env.timestamp);
      }
      continue;
    }

    // Legacy generic scope key
    const idx = env.data.findIndex((t) => t.id === task.id);
    if (idx >= 0) {
      const nextData = env.data.map((t, i) => (i === idx ? task : t));
      writeRawCache(key, nextData, env.timestamp);
    }
  }
}

/**
 * Patches an existing task in-place across all cached entries using the most
 * recently fetched snapshot as the source of truth so stale overlapping ranges
 * never overwrite newer fields.
 */
export function patchTaskInCache(
  taskId: string,
  updater: (task: TweekTask) => TweekTask,
  calendarId?: string,
): void {
  const keys = getAllMatchingTaskKeys(calendarId);
  let foundTask: TweekTask | null = null;
  let foundCalendarId = calendarId;
  let foundTimestamp = -1;

  for (const key of keys) {
    const env = readRawCache<TweekTask[]>(key);
    if (!env) continue;
    const match = env.data.find((t) => t.id === taskId);
    if (match && (!foundTask || env.timestamp > foundTimestamp)) {
      foundTask = match;
      foundCalendarId = match.calendarId || foundCalendarId;
      foundTimestamp = env.timestamp;
    }
  }

  if (!foundTask || !foundCalendarId) return;
  const updated = updater(foundTask);
  upsertTaskInCache(foundCalendarId, updated);
}

/**
 * Removes a task from all matching cached entries in-place without forcing a
 * full re-fetch.
 */
export function removeTaskFromCache(taskId: string, calendarId?: string): void {
  const keys = getAllMatchingTaskKeys(calendarId);
  for (const key of keys) {
    const env = readRawCache<TweekTask[]>(key);
    if (!env) continue;
    if (env.data.some((t) => t.id === taskId)) {
      writeRawCache(
        key,
        env.data.filter((t) => t.id !== taskId),
        env.timestamp,
      );
    }
  }
}

export function invalidateTaskCache(calendarId?: string): void {
  const accountHash = ensureAccountScope();
  const baseKeys = getAllMatchingTaskKeys(calendarId);
  const removedKeys = new Set<string>();

  const rc = getCacheInstance();
  for (const baseKey of baseKeys) {
    const rawKey = scopedKey(baseKey, accountHash);
    memoryStore.delete(rawKey);
    removedKeys.add(rawKey);
    if (rc) {
      rc.remove(rawKey);
    }
  }

  if (rc && removedKeys.size > 0) {
    untrackRawKeys(removedKeys);
  }
}

export function useTaskCache() {
  return {
    getCachedCalendars,
    setCachedCalendars,
    getCachedColors,
    setCachedColors,
    markSessionCacheStale,
    invalidateSessionCache,
    getCachedTasks,
    setCachedTasks,
    getCachedDatedTasks,
    setCachedDatedTasks,
    getCachedListTasks,
    setCachedListTasks,
    upsertTaskInCache,
    patchTaskInCache,
    removeTaskFromCache,
    invalidateTaskCache,
  };
}
