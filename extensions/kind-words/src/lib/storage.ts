import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useCallback, useEffect, useState } from "react";
import { remember } from "./pick";
import { SETTINGS, TONES, type Setting, type Tone } from "../types";

/** A compliment the user wrote themselves. Stored locally in Raycast. */
export interface CustomCompliment {
  id: string;
  text: string;
  tone: Tone;
  setting: Setting;
}

export type SavedKind = "compliment" | "note" | "reflection" | "question";

/** Something the user chose to keep: a compliment, a note they wrote, an answer to a question, or a question. */
export interface SavedItem {
  id: string;
  kind: SavedKind;
  /** The compliment, note, answer or question as saved. */
  text: string;
  /** Who a note is for, or who a reflection is about. */
  to?: string;
  /** For a reflection, the question it answers. */
  question?: string;
  /** The compliment or question id this came from, so saving the same one again toggles it off. */
  sourceId?: string;
  savedAt: string;
}

export type RecentKind = "compliments" | "templates" | "prompts";

export const KEYS = {
  recent: (kind: RecentKind) => `recent:${kind}`,
  saved: "saved",
  hidden: "hidden",
  tone: "filter:tone",
  custom: "custom-compliments",
} as const;

/** Validates a decoded value before a view or mutation can use it. */
export type Sanitize<T> = (raw: unknown) => T;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isDate = (value: unknown): value is string => nonempty(value) && Number.isFinite(Date.parse(value));
const optionalString = (value: unknown) => value === undefined || typeof value === "string";
const SAVED_KINDS: readonly string[] = ["compliment", "note", "reflection", "question"];

export const stringList: Sanitize<string[]> = (raw) =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];

export const savedList: Sanitize<SavedItem[]> = (raw) =>
  Array.isArray(raw)
    ? raw.filter(
        (x): x is SavedItem =>
          isRecord(x) &&
          nonempty(x.id) &&
          SAVED_KINDS.includes(x.kind as string) &&
          nonempty(x.text) &&
          isDate(x.savedAt) &&
          optionalString(x.to) &&
          optionalString(x.question) &&
          optionalString(x.sourceId),
      )
    : [];

export const customList: Sanitize<CustomCompliment[]> = (raw) =>
  Array.isArray(raw)
    ? raw.filter(
        (x): x is CustomCompliment =>
          isRecord(x) &&
          nonempty(x.id) &&
          nonempty(x.text) &&
          (TONES as readonly unknown[]).includes(x.tone) &&
          (SETTINGS as readonly unknown[]).includes(x.setting),
      )
    : [];

function decode<T>(
  key: string,
  raw: LocalStorage.Value | undefined,
  fallback: T,
  sanitize?: Sanitize<T>,
  writing = false,
): T {
  if (raw === undefined) return fallback;
  const invalid = new Error(`Couldn’t read “${key}”. Your stored data was left untouched.`);
  let parsed: unknown;
  try {
    if (typeof raw !== "string") throw invalid;
    parsed = JSON.parse(raw);
  } catch {
    throw invalid;
  }
  const result = sanitize ? sanitize(parsed) : (parsed as T);
  // Writing a filtered list back would erase every rejected entry, including private notes.
  if (key === KEYS.saved || key === KEYS.custom || key === KEYS.hidden) {
    if (!Array.isArray(parsed) || !Array.isArray(result)) throw invalid;
    if (parsed.length !== result.length && (key !== KEYS.custom || writing)) throw invalid;
    if (key !== KEYS.hidden && new Set(result.map((item) => item.id)).size !== result.length) throw invalid;
  }
  return result;
}

export async function readJSON<T>(key: string, fallback: T, sanitize?: Sanitize<T>): Promise<T> {
  return decode(key, await LocalStorage.getItem(key), fallback, sanitize);
}

const queues = new Map<string, Promise<unknown>>();

function enqueue<T>(key: string, change: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(change);
  queues.set(
    key,
    run.catch(() => undefined),
  );
  return run;
}

export function updateJSON<T>(key: string, fallback: T, fn: (current: T) => T, sanitize?: Sanitize<T>): Promise<T> {
  return enqueue(key, async () => {
    const current = decode(key, await LocalStorage.getItem(key), fallback, sanitize, true);
    const next = fn(current);
    if (next !== current) await LocalStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}

// Commands have separate queues. Only write records that changed, never a snapshot of someone else's saves.
const savedPrefix = "saved:";
const legacyPrefix = "saved-base:";

function savedSnapshot(snapshot: Record<string, LocalStorage.Value>) {
  const legacy = decode(KEYS.saved, snapshot[KEYS.saved], [], savedList);
  const items = new Map(legacy.map((item) => [item.id, item]));
  const damaged = new Set<string>();
  // A second command can still be copying the old array. Edits and removals always win over those copies.
  for (const prefix of [legacyPrefix, savedPrefix]) {
    for (const [key, raw] of Object.entries(snapshot)) {
      if (!key.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (prefix === savedPrefix && raw === "null") {
        items.delete(id);
        damaged.delete(id);
        continue;
      }
      try {
        const [item] = savedList([decode(key, raw, undefined)]);
        if (!item || item.id !== id) throw new Error("Invalid saved item.");
        items.set(id, item);
        damaged.delete(id);
      } catch {
        damaged.add(id);
      }
    }
  }
  return { legacy, items, damaged };
}

export async function readSaved(): Promise<SavedItem[]> {
  const { items, damaged } = savedSnapshot(await LocalStorage.allItems());
  if (damaged.size) {
    void showFailureToast(new Error("The original data is still on this device."), {
      title: "Couldn't read some saved items",
    });
  }
  return [...items.values()];
}

export function updateSaved(change: (items: SavedItem[]) => SavedItem[]): Promise<SavedItem[]> {
  return enqueue(KEYS.saved, async () => {
    const snapshot = await LocalStorage.allItems();
    const { legacy, items, damaged } = savedSnapshot(snapshot);
    const after = change([...items.values()]);
    const writes = new Map<string, SavedItem | null>();
    for (const item of after) {
      if (items.get(item.id) !== item) writes.set(item.id, item);
      items.delete(item.id);
    }
    for (const id of items.keys()) writes.set(id, null);
    if (!writes.size) return after;
    if (savedList(after).length !== after.length || [...writes.keys()].some((id) => damaged.has(id))) {
      throw new Error("Couldn't update a damaged saved item. Your data was left untouched.");
    }

    // Only the first change upgrades earlier builds. Retry interrupted copies from the untouched array.
    if (legacy.length) {
      for (const { id } of legacy) {
        if (damaged.has(id)) throw new Error("Couldn't upgrade a damaged saved item.");
      }
      for (const item of legacy) await LocalStorage.setItem(legacyPrefix + item.id, JSON.stringify(item));
      await LocalStorage.removeItem(KEYS.saved);
      const latest = await LocalStorage.allItems();
      for (const { id } of legacy) {
        if (latest[savedPrefix + id] !== undefined) await LocalStorage.removeItem(legacyPrefix + id);
      }
    }
    for (const [id, item] of writes) {
      const migrated = snapshot[legacyPrefix + id] !== undefined || legacy.some((row) => row.id === id);
      // A null record prevents a delayed copy from restoring a migrated item that was removed.
      if (item || migrated) await LocalStorage.setItem(savedPrefix + id, JSON.stringify(item));
      else await LocalStorage.removeItem(savedPrefix + id);
      if (migrated) await LocalStorage.removeItem(legacyPrefix + id).catch(() => undefined);
    }
    return after;
  });
}

/** Recent picks only steer shuffling, so a failed read is treated as no history. */
export function getRecent(kind: RecentKind): Promise<string[]> {
  return readJSON(KEYS.recent(kind), [], stringList).catch(() => []);
}

export function markRecent(kind: RecentKind, id: string): Promise<string[]> {
  const key = KEYS.recent(kind);
  return enqueue(key, async () => {
    const next = remember(await getRecent(kind), id);
    await LocalStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}

export function newId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

/** Every mounted useStored for a key hears about writes from the others (e.g. a pushed list and the card under it). */
const listeners = new Map<string, Set<(value: unknown) => void>>();

/**
 * React state mirrored to LocalStorage. @raycast/utils' useLocalStorage doesn't fit here: it replaces the whole
 * value, so two quick changes can drop each other, and it doesn't tell other mounted views about a write.
 */
export function useStored<T>(key: string, fallback: T, sanitize?: Sanitize<T>) {
  return useStorageState(
    key,
    fallback,
    () => readJSON(key, fallback, sanitize),
    (fn) => updateJSON(key, fallback, fn, sanitize),
  );
}

export function useSavedItems() {
  return useStorageState<SavedItem[]>(KEYS.saved, [], readSaved, updateSaved);
}

function useStorageState<T>(
  key: string,
  fallback: T,
  read: () => Promise<T>,
  write: (fn: (current: T) => T) => Promise<T>,
) {
  const [value, setValue] = useState<T>(fallback);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Set once this read no longer matters: the view closed, or a write delivered something newer.
    let superseded = false;
    const settle = (next: T, failure?: Error) => {
      setValue(next);
      setError(failure);
      setIsLoading(false);
    };
    // Read behind any write already queued for this key, so a view opened mid-write doesn't load the old value.
    (queues.get(key) ?? Promise.resolve())
      .then(() => read())
      .then(
        (stored) => {
          if (!superseded) settle(stored);
        },
        (failure) => {
          if (superseded) return;
          settle(fallback, failure instanceof Error ? failure : new Error(String(failure)));
          // Forms that only offer Save have no inline loading state. The other stores show a single retry view.
          if (key === KEYS.saved) showFailureToast(failure, { title: "Couldn't load what you saved" });
        },
      );
    const listener = (next: unknown) => {
      superseded = true;
      settle(next as T);
    };
    const set = listeners.get(key) ?? new Set();
    set.add(listener);
    listeners.set(key, set);
    return () => {
      superseded = true;
      set.delete(listener);
    };
  }, [key, attempt]);

  function reload() {
    setIsLoading(true);
    setAttempt((n) => n + 1);
  }

  const update = useCallback(
    async (fn: (current: T) => T): Promise<T> => {
      const next = await write(fn);
      listeners.get(key)?.forEach((notify) => notify(next));
      return next;
    },
    [key],
  );

  return { value, isLoading, error, reload, update };
}
