import { useCachedPromise } from "@raycast/utils";
import { type RefObject, useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { getBrowserWindows } from "./browsers/client";
import { createBrowserSnapshot, type BrowserSnapshot } from "./browsers/snapshot";
import { observeSearchSession, onSearchSessionEnd, searchSessionSnapshot } from "./browsers/search-session";
import type { BrowserConfig, BrowserWindow } from "./browsers/types";

const noSubscription = () => () => {};
const noSnapshot = () => undefined;

export function useBrowserList<T extends BrowserWindow[] | BrowserWindow | null>(
  browser: BrowserConfig,
  key: string,
  load: (browser: BrowserConfig, key: string) => Promise<T>,
  initialData: T | undefined,
  select: (windows: BrowserWindow[]) => T,
  abortable: RefObject<AbortController | null>,
) {
  const last = useRef<{ browserId: string; appPath?: string; key: string; data: T } | undefined>(undefined);
  const result = useCachedPromise(load, [browser, key], {
    initialData,
    keepPreviousData: false,
    abortable,
    onData: (data) => {
      last.current = { browserId: browser.id, appPath: browser.appPath, key, data };
    },
  });
  const { revalidate } = result;
  const isSearch = browser.engine === "search";
  const live = useSyncExternalStore(
    isSearch ? observeSearchSession : noSubscription,
    isSearch ? searchSessionSnapshot : noSnapshot,
  );
  useEffect(() => {
    if (browser.engine !== "search") return;
    return onSearchSessionEnd(() => {
      last.current = undefined;
      void revalidate();
    });
  }, [browser.engine, revalidate]);
  if (!isSearch) return result;
  if (live !== undefined) return { ...result, data: live === null ? undefined : select(live) };

  // A transient failure can reuse this session's last live result, including
  // an empty list. Neither a cached result nor a navigation seed can revive expired tabs.
  const previous =
    last.current?.browserId === browser.id && last.current.appPath === browser.appPath && last.current.key === key
      ? last.current.data
      : initialData;
  const data = result.isLoading || result.error ? previous : result.data;
  return { ...result, data };
}

/** Seed navigation once; every later request discovers live native windows. */
export function useBrowserSnapshot(browser: BrowserConfig, initialSnapshot?: BrowserSnapshot) {
  const candidate = createBrowserSnapshot(browser, initialSnapshot);
  const snapshot =
    !initialSnapshot || candidate.key === initialSnapshot.key ? candidate : createBrowserSnapshot(browser);
  const initial = useRef<BrowserSnapshot | undefined>(snapshot);
  const abortable = useRef<AbortController | null>(null);
  const load = useCallback((config: BrowserConfig, key: string) => {
    const seed = initial.current;
    initial.current = undefined;
    return getBrowserWindows(config, seed?.key === key ? seed.nativeWindows : undefined, abortable.current?.signal);
  }, []);

  return useBrowserList(browser, snapshot.key, load, snapshot.windows, (windows) => windows, abortable);
}
