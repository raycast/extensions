import { useCachedPromise } from "@raycast/utils";
import { type RefObject, useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { getBrowserWindows } from "./browsers/client";
import { createBrowserSnapshot, windowsForInstallation, type BrowserSnapshot } from "./browsers/snapshot";
import { withEarlySearchTabs } from "./browsers/search-snapshot";
import type { Window } from "./windows";
import { observeSearchView, onSearchSessionEnd, searchViewState } from "./browsers/search-session";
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
  preview?: T,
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
    isSearch ? observeSearchView : noSubscription,
    isSearch ? searchViewState : noSnapshot,
  );
  useEffect(() => {
    if (browser.engine !== "search") return;
    return onSearchSessionEnd(() => {
      last.current = undefined;
      void revalidate();
    });
  }, [browser.engine, revalidate]);
  if (!isSearch) return { ...result, isPreview: false };
  const { installation } = browser;
  if (live === null) return { ...result, data: undefined, isPreview: false };
  if (live !== undefined) {
    const windows = installation ? windowsForInstallation(live.windows, installation, live.native) : live.windows;
    return { ...result, data: select(windows), isPreview: false };
  }

  // A transient failure can reuse this session's last live result, including
  // an empty list. Neither a cached result nor a navigation seed can revive expired tabs.
  const previous =
    last.current?.browserId === browser.id && last.current.appPath === browser.appPath && last.current.key === key
      ? last.current.data
      : initialData;
  const data = result.isLoading || result.error ? previous : result.data;
  if (installation && data) {
    const windows = windowsForInstallation(Array.isArray(data) ? data : [data], installation);
    return { ...result, data: select(windows), isPreview: false };
  }
  const isPreview = data === undefined && result.isLoading && !result.error && preview !== undefined;
  return { ...result, data: isPreview ? preview : data, isPreview };
}

/** Seed navigation once; every later request discovers live native windows. */
export function useBrowserSnapshot(
  browser: BrowserConfig,
  initialSnapshot?: BrowserSnapshot,
  preview?: BrowserWindow[],
  searchOwner?: Window,
) {
  const candidate = createBrowserSnapshot(browser, initialSnapshot);
  const snapshot =
    !initialSnapshot || candidate.key === initialSnapshot.key ? candidate : createBrowserSnapshot(browser);
  const initial = useRef<BrowserSnapshot | undefined>(snapshot);
  // Raycast can abort the first request and immediately restart it on mount.
  // Keep the PID hint for that restart even after consuming the native seed.
  const owners = snapshot.nativeWindows ?? (searchOwner ? [searchOwner] : []);
  const firstOwner = useRef({ key: snapshot.key, owner: owners.length === 1 ? owners[0] : undefined });
  const abortable = useRef<AbortController | null>(null);
  const load = useCallback((config: BrowserConfig, key: string) => {
    const seed = initial.current;
    initial.current = undefined;
    const signal = abortable.current?.signal;
    const native = seed?.key === key ? seed.nativeWindows : undefined;
    const complete = getBrowserWindows(config, native, signal);
    if (config.engine !== "search" || firstOwner.current.key !== key || seed?.windows) return complete;
    return withEarlySearchTabs(config, firstOwner.current.owner, complete, signal);
  }, []);

  return useBrowserList(
    browser,
    snapshot.key,
    load,
    snapshot.windows,
    (windows) => windows,
    abortable,
    preview?.length && snapshot.key === initialSnapshot?.key ? preview : undefined,
  );
}
