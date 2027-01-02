import { Cache, launchCommand, LaunchType } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { RemctlError, workspace } from "./remctl";
import type { Reminder, Snapshot, WorkspacePage } from "./types";

/**
 * Every command renders from this shared on-disk cache on its first frame, then
 * revalidates once. Writes patch the cached rows first (optimistic), so the UI
 * changes before RemCTL returns, and roll back if the write fails.
 */
const cache = new Cache({ capacity: 64 * 1024 * 1024 });
const SNAPSHOT_KEY = "snapshot-v1";

type Stored = { items: Reminder[] };

export function readCache<T>(key: string): T | undefined {
  const raw = cache.get(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, value: unknown) {
  cache.set(key, JSON.stringify(value));
}

/** Read every page of a workspace query (500 rows per page). RemCTL itself refuses more than 100,000 reminders. */
async function readAll(request: Record<string, unknown>): Promise<WorkspacePage> {
  let page = await workspace<WorkspacePage>({ ...request, limit: 500 });
  const items = [...page.items];
  let offset = 0;
  while (page.nextOffset !== null && page.nextOffset !== undefined) {
    if (page.nextOffset <= offset) throw new RemctlError("RemCTL returned the same page of reminders twice.");
    offset = page.nextOffset;
    page = await workspace<WorkspacePage>({ ...request, limit: 500, offset });
    items.push(...page.items);
  }
  return { ...page, items };
}

// Stores mounted in this process, so a write can patch and refresh all of them.
type Registration = { key: string; set: (value: Stored) => void; revalidate: () => void };
const mounted = new Set<Registration>();
let epoch = 0;
let inFlight = 0;

/** True if no write started since `started`: rows read before a write would undo it. */
const stillCurrent = (started: number) => started === epoch && inFlight === 0;

export async function fetchSnapshot(): Promise<Snapshot> {
  const started = epoch;
  const page = await readAll({ view: "all" });
  const snapshot: Snapshot = {
    items: page.items,
    lists: page.lists,
    sections: page.sections,
    smartLists: page.smartLists,
    counts: page.counts,
    generatedAt: page.generatedAt,
  };
  if (stillCurrent(started)) writeCache(SNAPSHOT_KEY, snapshot);
  return snapshot;
}

export function cachedSnapshot() {
  return readCache<Snapshot>(SNAPSHOT_KEY);
}

function useStored<T extends Stored>(key: string, fetcher: () => Promise<T>, enabled = true) {
  const [data, setData] = useState<T | undefined>(() => (enabled ? readCache<T>(key) : undefined));
  const [isLoading, setIsLoading] = useState(enabled);
  const [error, setError] = useState<Error>();
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  // What this hook shows now. A read for an earlier key or a disabled query must not land.
  const current = useRef({ key, enabled });
  current.current = { key, enabled };

  const revalidate = useCallback(async () => {
    // A read lands only while this hook still shows the same key, enabled.
    const live = () => current.current.key === key && current.current.enabled;
    if (!live()) return;
    const started = epoch;
    setIsLoading(true);
    try {
      const fresh = await fetcherRef.current();
      if (!live()) return;
      if (stillCurrent(started)) {
        writeCache(key, fresh);
        setData(fresh);
      }
      setError(undefined);
    } catch (caught) {
      if (live()) setError(caught as Error);
    } finally {
      if (live()) setIsLoading(false);
    }
  }, [key]);

  useEffect(() => {
    if (!enabled) {
      setData(undefined);
      setError(undefined);
      setIsLoading(false);
      return;
    }
    setError(undefined);
    setData(readCache<T>(key));
    revalidate();
    const registration: Registration = {
      key,
      set: (value) => setData(value as T),
      revalidate: () => void revalidate(),
    };
    mounted.add(registration);
    return () => void mounted.delete(registration);
  }, [key, revalidate, enabled]);

  return { data, isLoading, error, revalidate };
}

/** Every active reminder, the lists with counts, sections, and smart lists. */
export function useSnapshot() {
  const { data, ...rest } = useStored<Snapshot>(SNAPSHOT_KEY, fetchSnapshot);
  return { snapshot: data, ...rest };
}

/** One list in Reminders' manual order, optionally with completed reminders. */
export function useListItems(listId: number | undefined, includeCompleted: boolean) {
  return useStored<Stored>(
    `list-${listId}-${includeCompleted ? "all" : "active"}`,
    async () => ({ items: (await readAll({ view: "all", listId, includeCompleted, sort: "manual" })).items }),
    listId !== undefined,
  );
}

/** A custom smart list, evaluated by RemCTL with Reminders' own filter rules. */
export function useSmartListItems(smartId: number | undefined) {
  return useStored<Stored>(
    `smart-${smartId}`,
    async () => ({ items: (await readAll({ view: "smart", smartId })).items }),
    smartId !== undefined,
  );
}

/** Recently completed reminders, the latest first. */
export function useCompletedItems(enabled: boolean) {
  return useStored<Stored>(
    "completed",
    async () => ({
      items: (await workspace<WorkspacePage>({ view: "completed", sort: "completed", limit: 300 })).items,
    }),
    enabled,
  );
}

/** Patch a reminder everywhere it is cached in this process. Returns an undo. */
export type Patch = (reminder: Reminder) => Reminder | null;

function applyPatch(patch: Patch) {
  // Several mounted views can share one cache key (a pushed list view over My Lists,
  // Show List). Patch each key once, and keep the copy from before the patch.
  const before = new Map<string, Stored>();
  const after = new Map<string, Stored>();
  for (const store of mounted) {
    if (!after.has(store.key)) {
      const current = readCache<Stored>(store.key);
      if (!current) continue;
      before.set(store.key, current);
      const items = current.items.flatMap((item) => {
        const next = patch(item);
        return next ? [next] : [];
      });
      after.set(store.key, { ...current, items });
      writeCache(store.key, after.get(store.key));
    }
    store.set(after.get(store.key)!);
  }
  return () => {
    for (const [key, value] of before) writeCache(key, value);
    for (const store of mounted) {
      const value = before.get(store.key);
      if (value) store.set(value);
    }
  };
}

let refreshTimer: NodeJS.Timeout | undefined;

/** Revalidate every mounted store and the menu bar shortly after a burst of writes. */
export function refreshEverything() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    for (const store of mounted) store.revalidate();
    refreshMenuBar();
  }, 150);
}

export function refreshMenuBar() {
  launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
}

/** Run a RemCTL write with an optimistic patch; roll back if it fails. */
export async function mutate<T>(action: () => Promise<T>, patch?: Patch): Promise<T> {
  epoch += 1;
  inFlight += 1;
  const undo = patch ? applyPatch(patch) : undefined;
  try {
    return await action();
  } catch (error) {
    undo?.();
    throw error;
  } finally {
    inFlight -= 1;
    refreshEverything();
  }
}
