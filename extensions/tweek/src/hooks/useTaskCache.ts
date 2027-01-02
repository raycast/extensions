import { Cache } from "@raycast/api";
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
const KEYS_INDEX_KEY = "__task_cache_keys__";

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

function getTrackedKeys(): string[] {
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

function trackKey(key: string): void {
  const rc = getCacheInstance();
  if (!rc) return;
  try {
    const current = getTrackedKeys();
    if (!current.includes(key)) {
      current.push(key);
      rc.set(KEYS_INDEX_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore cache tracking failure
  }
}

function untrackKeys(removedKeys: Set<string>): void {
  const rc = getCacheInstance();
  if (!rc) return;
  try {
    const current = getTrackedKeys();
    const updated = current.filter((k) => !removedKeys.has(k));
    rc.set(KEYS_INDEX_KEY, JSON.stringify(updated));
  } catch {
    // Ignore cache index update failure
  }
}

function readRawCache<T>(key: string): CacheEnvelope<T> | null {
  const rc = getCacheInstance();
  const raw = rc ? (rc.get(key) ?? memoryStore.get(key)) : memoryStore.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CacheEnvelope<T>;
  } catch {
    return null;
  }
}

function writeRawCache<T>(key: string, data: T, timestamp = Date.now()): void {
  const envelope: CacheEnvelope<T> = {
    timestamp,
    data,
  };
  const serialized = JSON.stringify(envelope);
  memoryStore.set(key, serialized);
  const rc = getCacheInstance();
  if (rc) {
    rc.set(key, serialized);
    trackKey(key);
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
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const promise = fetcher().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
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
 * Clears cached calendar and custom-color metadata from both memory and the
 * persistent Raycast cache so newly added calendars/lists are picked up on refresh.
 */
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

export function invalidateSessionCache(): void {
  const sessionKeys = ["calendars_session", "colors_session"];
  const removedKeys = new Set<string>();

  for (const key of sessionKeys) {
    memoryStore.delete(key);
    removedKeys.add(key);
  }

  const rc = getCacheInstance();
  if (rc) {
    for (const key of sessionKeys) {
      rc.remove(key);
    }
    untrackKeys(removedKeys);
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

/**
 * Looks up cached dated tasks for `[dateFrom, dateTo]`.
 * First checks for an exact key match, then falls back to any cached dated
 * window for the same calendar that completely covers `[dateFrom, dateTo]`
 * (preferring the freshest entry), so widgets, dashboard, and AI tools share
 * one fetch instead of making overlapping read calls.
 */
export function getCachedDatedTasks(
  calendarId: string,
  dateFrom: string,
  dateTo: string,
  allowStale = false,
): { tasks: TweekTask[]; isStale: boolean; updatedAt: number } | null {
  const now = Date.now();
  const exactKey = getDatedTaskCacheKey(calendarId, dateFrom, dateTo);
  const exactEnv = readRawCache<TweekTask[]>(exactKey);
  if (exactEnv) {
    const isStale = now - exactEnv.timestamp > TASK_CACHE_TTL_MS;
    if (!isStale) {
      return {
        tasks: exactEnv.data,
        isStale: false,
        updatedAt: exactEnv.timestamp,
      };
    }
  }

  const prefix = `tasks_${calendarId}_dated_`;
  const candidateKeys = new Set<string>(getTrackedKeys());
  for (const k of memoryStore.keys()) {
    candidateKeys.add(k);
  }

  let bestFresh: { tasks: TweekTask[]; updatedAt: number } | null = null;
  let bestStale: { tasks: TweekTask[]; updatedAt: number } | null = exactEnv
    ? { tasks: exactEnv.data, updatedAt: exactEnv.timestamp }
    : null;

  for (const key of candidateKeys) {
    if (!key.startsWith(prefix) || key === exactKey) continue;
    const match = DATED_KEY_REGEX.exec(key);
    if (!match) continue;
    const [, matchedCalId, cachedFrom, cachedTo] = match;
    if (matchedCalId !== calendarId) continue;
    if (cachedFrom > dateFrom || cachedTo < dateTo) continue;

    const env = readRawCache<TweekTask[]>(key);
    if (!env) continue;
    const isStale = now - env.timestamp > TASK_CACHE_TTL_MS;
    const sliced = env.data.filter(
      (t) => Boolean(t.date) && t.date! >= dateFrom && t.date! <= dateTo,
    );

    if (!isStale) {
      if (!bestFresh || env.timestamp > bestFresh.updatedAt) {
        bestFresh = { tasks: sliced, updatedAt: env.timestamp };
      }
    } else if (allowStale) {
      if (!bestStale || env.timestamp > bestStale.updatedAt) {
        bestStale = { tasks: sliced, updatedAt: env.timestamp };
      }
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

function getAllMatchingTaskKeys(calendarId?: string): string[] {
  const prefix = calendarId ? `tasks_${calendarId}_` : "tasks_";
  const allKeys = new Set<string>(getTrackedKeys());
  for (const k of memoryStore.keys()) {
    allKeys.add(k);
  }
  return Array.from(allKeys).filter((k) => k.startsWith(prefix));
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
 * Patches an existing task in-place across all cached entries (and moves it
 * between dated/list caches if its date or listId changed).
 */
export function patchTaskInCache(
  taskId: string,
  updater: (task: TweekTask) => TweekTask,
  calendarId?: string,
): void {
  const keys = getAllMatchingTaskKeys(calendarId);
  let foundTask: TweekTask | null = null;
  let foundCalendarId = calendarId;

  for (const key of keys) {
    const env = readRawCache<TweekTask[]>(key);
    if (!env) continue;
    const match = env.data.find((t) => t.id === taskId);
    if (match) {
      foundTask = match;
      foundCalendarId = match.calendarId || foundCalendarId;
      break;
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
  const prefix = calendarId ? `tasks_${calendarId}_` : "tasks_";
  const removedKeys = new Set<string>();

  // 1. In-memory store
  for (const k of Array.from(memoryStore.keys())) {
    if (k.startsWith(prefix)) {
      memoryStore.delete(k);
      removedKeys.add(k);
    }
  }

  // 2. Persistent Raycast Cache across all processes
  const rc = getCacheInstance();
  if (rc) {
    const tracked = getTrackedKeys();
    for (const k of tracked) {
      if (k.startsWith(prefix)) {
        rc.remove(k);
        removedKeys.add(k);
      }
    }
    untrackKeys(removedKeys);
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
