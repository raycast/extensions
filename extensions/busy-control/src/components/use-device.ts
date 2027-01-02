import { useEffect } from "react";
import { useCachedPromise, usePromise } from "@raycast/utils";
import type { BusyApi } from "../api/busy-api";
import { toBusyError } from "../api/errors";
import { getApi, getHost } from "../preferences";

/** Each command shows errors in its own view, so the default failure toast is off. */
const onError = () => undefined;

/**
 * Loads live state. Nothing is stored, so old state is never shown as current.
 * With `refreshMs`, it loads again that long after each load ends.
 */
export function useDevice<T>(load: (api: BusyApi) => Promise<T>, refreshMs?: number) {
  const { data, error, isLoading, revalidate, mutate } = usePromise(async () => load(getApi()), [], { onError });
  useEffect(() => {
    if (!refreshMs || isLoading) return;
    const timer = setTimeout(revalidate, refreshMs);
    return () => clearTimeout(timer);
  }, [refreshMs, isLoading, revalidate]);
  return { data, error: error && toBusyError(error), isLoading, revalidate, mutate };
}

/** Loads state and keeps the last good result for use when the device is offline. */
export function useCachedDevice<T>(load: (api: BusyApi) => Promise<T>) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    // The address is part of the cache key, so one device never shows the apps of another.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (_host: string) => load(getApi()),
    [getHost()],
    { onError },
  );
  return { data, error: error && toBusyError(error), isLoading, revalidate };
}
