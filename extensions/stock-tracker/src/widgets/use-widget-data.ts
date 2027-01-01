import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

/** Keeps the last result on screen while the widget refreshes it every `interval` milliseconds. */
export function useWidgetData<T>(key: string, load: (signal: AbortSignal) => Promise<T>, interval: number) {
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = useCachedPromise(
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

  // Raycast keeps the widget running while its card is visible, so refresh it while it's on screen.
  useEffect(() => {
    const timer = setInterval(revalidate, interval);
    return () => clearInterval(timer);
  }, [revalidate, interval]);

  return { data, error, isLoading, refresh: revalidate };
}
