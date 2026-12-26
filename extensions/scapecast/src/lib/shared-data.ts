import { useEffect, useReducer } from "react";

type Entry = { data?: unknown; error?: Error; isLoading: boolean };

// Raycast doesn't re-render a pushed view when the view underneath changes, so data that several views show is kept
// here, and a reload from any view updates all of them.
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

function update(key: string, change: Partial<Entry>) {
  entries.set(key, { isLoading: false, ...entries.get(key), ...change });
  listeners.get(key)?.forEach((listener) => listener());
}

async function load(key: string, fetcher: (force: boolean) => Promise<unknown>, force: boolean) {
  update(key, { isLoading: true });
  try {
    update(key, { data: await fetcher(force), error: undefined, isLoading: false });
  } catch (error) {
    update(key, { error: error instanceof Error ? error : new Error(String(error)), isLoading: false });
  }
}

export function useSharedData<T>(key: string | undefined, fetcher: (force: boolean) => Promise<T>) {
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    if (!key) return;
    const keyListeners = listeners.get(key) ?? new Set();
    listeners.set(key, keyListeners);
    keyListeners.add(rerender);
    const entry = entries.get(key);
    if (!entry || (!entry.data && !entry.isLoading)) load(key, fetcher, false);
    return () => {
      keyListeners.delete(rerender);
    };
  }, [key]);

  const entry = key ? entries.get(key) : undefined;
  return {
    data: entry?.data as T | undefined,
    error: entry?.error,
    isLoading: key ? (entry?.isLoading ?? true) : false,
    reload: (force = true) => (key ? load(key, fetcher, force) : Promise.resolve()),
  };
}
