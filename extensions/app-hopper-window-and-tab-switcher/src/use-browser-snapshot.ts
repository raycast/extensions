import { useCachedPromise } from "@raycast/utils";
import { type RefObject, useCallback, useRef } from "react";
import { getBrowserWindows } from "./browsers/client";
import { getBrowserById } from "./browsers/registry";
import { createBrowserSnapshot, type BrowserSnapshot } from "./browsers/snapshot";
import type { BrowserConfig } from "./browsers/types";

export function useBrowserList<T>(
  browser: BrowserConfig,
  key: string,
  load: (browserId: string, key: string) => Promise<T>,
  initialData: T | undefined,
  abortable: RefObject<AbortController | null>,
) {
  const last = useRef<{ browserId: string; key: string; data: T } | undefined>(undefined);
  const result = useCachedPromise(load, [browser.id, key], {
    initialData,
    keepPreviousData: false,
    abortable,
    onData: (data) => {
      last.current = { browserId: browser.id, key, data };
    },
  });
  // Search handles belong to this helper session. During revalidation prefer
  // the latest live response, including a closed window or an empty list.
  if (browser.engine === "search" && (result.isLoading || result.error)) {
    return {
      ...result,
      data: last.current?.browserId === browser.id && last.current.key === key ? last.current.data : initialData,
    };
  }
  return result;
}

/** Seed navigation once; every later request discovers live native windows. */
export function useBrowserSnapshot(browser: BrowserConfig, initialSnapshot?: BrowserSnapshot) {
  const candidate = createBrowserSnapshot(browser, initialSnapshot);
  const snapshot =
    !initialSnapshot || candidate.key === initialSnapshot.key ? candidate : createBrowserSnapshot(browser);
  const initial = useRef<BrowserSnapshot | undefined>(snapshot);
  const abortable = useRef<AbortController | null>(null);
  const load = useCallback((browserId: string, key: string) => {
    const config = getBrowserById(browserId);
    if (!config) throw new Error(`Unsupported browser: ${browserId}`);
    const seed = initial.current;
    initial.current = undefined;
    return getBrowserWindows(config, seed?.key === key ? seed.nativeWindows : undefined, abortable.current?.signal);
  }, []);

  return useBrowserList(browser, snapshot.key, load, snapshot.windows, abortable);
}
