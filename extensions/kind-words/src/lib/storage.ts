import { LocalStorage, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { remember } from "./pick";
import { SETTINGS, TONES, type Setting, type Tone } from "../types";

/** A compliment the user wrote themselves. Lives only in this Mac's Raycast storage. */
export interface CustomCompliment {
  id: string;
  text: string;
  tone: Tone;
  setting: Setting;
  createdAt: string;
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
  custom: "custom-compliments",
} as const;

/** Turns whatever was stored into a usable value. Entries that don't fit are dropped rather than crashing a view. */
export type Sanitize<T> = (raw: unknown) => T;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const optionalString = (value: unknown) => value === undefined || typeof value === "string";
const SAVED_KINDS: readonly string[] = ["compliment", "note", "reflection", "question"];

export const stringList: Sanitize<string[]> = (raw) =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];

export const savedList: Sanitize<SavedItem[]> = (raw) =>
  Array.isArray(raw)
    ? raw.filter(
        (x): x is SavedItem =>
          isRecord(x) &&
          typeof x.id === "string" &&
          SAVED_KINDS.includes(x.kind as string) &&
          typeof x.text === "string" &&
          typeof x.savedAt === "string" &&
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
          typeof x.id === "string" &&
          typeof x.text === "string" &&
          x.text.trim().length > 0 &&
          (TONES as readonly unknown[]).includes(x.tone) &&
          (SETTINGS as readonly unknown[]).includes(x.setting),
      )
    : [];

export async function readJSON<T>(key: string, fallback: T, sanitize?: Sanitize<T>): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key);
  if (raw === undefined) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // A corrupt value would otherwise break every launch; start that key over instead.
    await LocalStorage.removeItem(key);
    return fallback;
  }
  return sanitize ? sanitize(parsed) : (parsed as T);
}

export async function writeJSON<T>(key: string, value: T): Promise<void> {
  await LocalStorage.setItem(key, JSON.stringify(value));
}

/** Writes per key run one at a time within this command, so two quick updates can't drop each other. */
const queues = new Map<string, Promise<unknown>>();

/**
 * Read-modify-write that returns the stored result, serialized per key within this command.
 * LocalStorage has no compare-and-swap, so a different command or AI tool writing the same key at
 * the same moment can still overwrite this write.
 */
export function updateJSON<T>(key: string, fallback: T, fn: (current: T) => T, sanitize?: Sanitize<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(async () => {
    const next = fn(await readJSON(key, fallback, sanitize));
    await writeJSON(key, next);
    return next;
  });
  queues.set(
    key,
    run.catch(() => undefined),
  );
  return run;
}

/** Recent picks only steer shuffling, so a failed read is treated as no history. */
export function getRecent(kind: RecentKind): Promise<string[]> {
  return readJSON(KEYS.recent(kind), [], stringList).catch(() => []);
}

export function markRecent(kind: RecentKind, id: string): Promise<string[]> {
  return updateJSON(KEYS.recent(kind), [], (recent) => remember(recent, id), stringList);
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Every mounted useStored for a key hears about writes from the others (e.g. a pushed list and the card under it). */
const listeners = new Map<string, Set<(value: unknown) => void>>();

function reportFailedRead() {
  showToast({
    style: Toast.Style.Failure,
    title: "Couldn't load everything",
    message: "Saved or hidden items may be missing. Reopen the command to try again.",
  }).catch(() => undefined);
}

/** React state mirrored to LocalStorage. */
export function useStored<T>(key: string, fallback: T, sanitize?: Sanitize<T>) {
  const [value, setValue] = useState<T>(fallback);
  const [isLoading, setIsLoading] = useState(true);
  const fallbackRef = useRef(fallback);
  const sanitizeRef = useRef(sanitize);

  useEffect(() => {
    // Set once the first read no longer matters: the view closed, or a write delivered something newer.
    let superseded = false;
    // Read behind any write already queued for this key, so a view opened mid-write doesn't load the old value.
    (queues.get(key) ?? Promise.resolve())
      .then(() => readJSON(key, fallbackRef.current, sanitizeRef.current))
      .catch(() => {
        if (!superseded) reportFailedRead();
        return fallbackRef.current;
      })
      .then((stored) => {
        if (superseded) return;
        setValue(stored);
        setIsLoading(false);
      });
    const listener = (next: unknown) => {
      superseded = true;
      setValue(next as T);
      setIsLoading(false);
    };
    const set = listeners.get(key) ?? new Set();
    set.add(listener);
    listeners.set(key, set);
    return () => {
      superseded = true;
      set.delete(listener);
    };
  }, [key]);

  const update = useCallback(
    async (fn: (current: T) => T): Promise<T> => {
      const next = await updateJSON(key, fallbackRef.current, fn, sanitizeRef.current);
      listeners.get(key)?.forEach((notify) => notify(next));
      return next;
    },
    [key],
  );

  return { value, isLoading, update };
}
