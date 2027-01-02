import { useEffect, useReducer } from "react";
import { toError } from "./refresh-toast";

type Entry = { data?: unknown; error?: Error; isLoading: boolean };

// Raycast doesn't re-render a pushed view when the view underneath changes, so data that several views show is kept
// here, and a reload from any view updates all of them. Each view re-checks the disk cache when it opens, so data
// that has expired there is refetched.
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
// The latest load of each key. An older load that finishes later is ignored, so it can't replace newer data.
const generations = new Map<string, number>();

function update(key: string, change: Partial<Entry>) {
  entries.set(key, { isLoading: false, ...entries.get(key), ...change });
  listeners.get(key)?.forEach((listener) => listener());
}

// Thrown by a fetcher that got only some of its data: the views still get `data`, and the error is still reported.
export class PartialDataError extends Error {
  constructor(
    readonly data: unknown,
    cause: Error,
  ) {
    super(cause.message);
  }
}

export async function loadSharedData(key: string, fetcher: (force: boolean) => Promise<unknown>, force: boolean) {
  const generation = (generations.get(key) ?? 0) + 1;
  generations.set(key, generation);
  update(key, { isLoading: true });
  try {
    const data = await fetcher(force);
    if (generations.get(key) === generation) update(key, { data, error: undefined, isLoading: false });
  } catch (error) {
    const failure = toError(error);
    const partial = error instanceof PartialDataError ? { data: error.data } : {};
    if (generations.get(key) === generation) update(key, { ...partial, error: failure, isLoading: false });
    return failure;
  }
}

export function useSharedData<T>(key: string | undefined, fetcher: (force: boolean) => Promise<T>) {
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    if (!key) return;
    const keyListeners = listeners.get(key) ?? new Set();
    listeners.set(key, keyListeners);
    keyListeners.add(rerender);
    if (!entries.get(key)?.isLoading) loadSharedData(key, fetcher, false);
    return () => {
      keyListeners.delete(rerender);
    };
  }, [key]);

  const entry = key ? entries.get(key) : undefined;
  return {
    data: entry?.data as T | undefined,
    error: entry?.error,
    isLoading: key ? (entry?.isLoading ?? true) : false,
    reload: (force = true) => (key ? loadSharedData(key, fetcher, force) : Promise.resolve(undefined)),
  };
}
