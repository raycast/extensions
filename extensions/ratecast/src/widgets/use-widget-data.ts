import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

/** Keeps the last result on screen while the widget refreshes it every `intervalMs` milliseconds. */
export function useWidgetData<T>(key: string, load: (signal: AbortSignal) => Promise<T>, intervalMs: number) {
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate, mutate } = useCachedPromise(
    // `key` keeps each widget's cached data apart. The hook sets `abortable` before every call.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    (_key: string) => load(abortable.current!.signal),
    [key],
    {
      abortable,
      keepPreviousData: true,
      // Widgets can't show a toast on their own, so the card shows the error instead.
      onError: () => {},
    },
  );

  useEffect(() => {
    const timer = setInterval(revalidate, intervalMs);
    return () => clearInterval(timer);
  }, [revalidate, intervalMs]);

  return { data, error, isLoading, refresh: revalidate, mutate };
}
