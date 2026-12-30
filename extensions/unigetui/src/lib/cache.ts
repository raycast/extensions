import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";

export const CACHE_VERSION = 1;

const cache = new Cache({ namespace: "unigetui-v1" });

interface CacheEnvelope<T> {
  v: number;
  ts: number;
  data: T;
}

export function readCachedEntry<T>(key: string): CacheEnvelope<T> | null {
  try {
    const raw = cache.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEnvelope<T>>;
    if (parsed.v !== CACHE_VERSION || typeof parsed.ts !== "number" || !("data" in parsed)) {
      cache.remove(key);
      return null;
    }
    return parsed as CacheEnvelope<T>;
  } catch {
    try {
      cache.remove(key);
    } catch {
      // Ignore cache eviction error
    }
    return null;
  }
}

export function writeCachedEntry<T>(key: string, data: T): void {
  try {
    const envelope: CacheEnvelope<T> = {
      v: CACHE_VERSION,
      ts: Date.now(),
      data,
    };
    cache.set(key, JSON.stringify(envelope));
  } catch {
    // Ignore disk cache write errors so live UI state is preserved
  }
}

export interface UseCachedQueryOptions<T> {
  cacheKey: string;
  fetcher: (signal: AbortSignal) => Promise<T>;
  failureToastTitle: string;
  execute?: boolean;
  prepareForCache?: (data: T) => T;
}

export interface UseCachedQueryResult<T> {
  data: T | undefined;
  error: Error | undefined;
  isLoading: boolean;
  isCached: boolean;
  isStale: boolean;
  revalidate: () => void;
}

export function useCachedQuery<T>({
  cacheKey,
  fetcher,
  failureToastTitle,
  execute = true,
  prepareForCache,
}: UseCachedQueryOptions<T>): UseCachedQueryResult<T> {
  const abortable = useRef<AbortController | undefined>(undefined);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const prepareRef = useRef(prepareForCache);
  prepareRef.current = prepareForCache;

  const cachedEntry = useMemo(() => (execute ? readCachedEntry<T>(cacheKey) : null), [cacheKey, execute]);

  const [liveState, setLiveState] = useState<{ key: string; data: T } | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [scopedError, setScopedError] = useState<{ key: string; error: Error } | null>(null);
  const lastThrownRef = useRef<{ key: string; error: Error } | null>(null);

  const {
    isLoading: baseIsLoading,
    error: hookError,
    revalidate,
  } = usePromise(
    async (key: string): Promise<{ key: string; data: T }> => {
      const controller = abortable.current;
      const signal = controller ? controller.signal : new AbortController().signal;
      try {
        const data = await fetcherRef.current(signal);
        return { key, data };
      } catch (err) {
        const normalized = err instanceof Error ? err : new Error(String(err));
        if (normalized.name !== "AbortError") {
          lastThrownRef.current = { key, error: normalized };
        }
        throw normalized;
      }
    },
    [cacheKey],
    {
      execute,
      abortable,
      failureToastOptions: {
        title: failureToastTitle,
      },
      onData: (result) => {
        setLiveState(result);
        setSettledKey(result.key);
        setScopedError((prev) => (prev?.key === result.key ? null : prev));
        const toStore = prepareRef.current ? prepareRef.current(result.data) : result.data;
        writeCachedEntry(result.key, toStore);
      },
    },
  );

  useEffect(() => {
    if (hookError && lastThrownRef.current?.error === hookError) {
      setScopedError(lastThrownRef.current);
      setSettledKey(lastThrownRef.current.key);
    }
  }, [hookError]);

  const hasLive = liveState?.key === cacheKey;
  const activeError = scopedError?.key === cacheKey ? scopedError.error : undefined;
  const data = hasLive ? liveState.data : cachedEntry?.data;
  const isCached = !hasLive && cachedEntry !== null;
  const isStale = isCached || Boolean(activeError && data !== undefined);
  const isLoading = execute && (baseIsLoading || (settledKey !== cacheKey && !hasLive));

  return {
    data,
    error: activeError,
    isLoading,
    isCached,
    isStale,
    revalidate,
  };
}
