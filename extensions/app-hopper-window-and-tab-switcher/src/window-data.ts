import { getBrowserByAppName, tabSessions } from "./browsers/registry";
import type { AppWindowData } from "./app-window-evidence";
import { getBrowserSummary, getBrowserWindows } from "./browsers/client";
import { createBrowserSnapshot, retainBrowserSnapshot, summarizeBrowserWindows } from "./browsers/snapshot";
import { getApplicationOrder } from "./helpers/app-order";
import {
  AXWindow,
  RunningAppMetadata,
  Window,
  getRunningApplicationMetadata,
  getRunningApplications,
  queryAXWindows,
  queryAXWindowsBatch,
  queryDesktopSnapshot,
  queryWindows,
  sameWindow,
} from "./windows";

export interface WindowSearchData extends AppWindowData {
  /** App names are searchable before we know which window action each row needs. */
  isApplicationPreview?: boolean;
  windows: Window[];
  applicationOrder: number[];
  applications: RunningAppMetadata[];
  metadataByPid: Record<number, RunningAppMetadata>;
}

export function emptyWindowData(): WindowSearchData {
  return {
    windows: [],
    applications: [],
    applicationOrder: [],
    metadataByPid: {},
    browserCounts: {},
    browserTabs: {},
    axWindowsByPid: {},
  };
}

interface WindowDataQueries {
  queryWindows: typeof queryWindows;
  getRunningApplicationMetadata: typeof getRunningApplicationMetadata;
  queryAXWindows: typeof queryAXWindows;
  getBrowserSummary: typeof getBrowserSummary;
  getBrowserWindows?: typeof getBrowserWindows;
  getApplicationOrder?: typeof getApplicationOrder;
  getRunningApplications?: typeof getRunningApplications;
  queryDesktopSnapshot?: typeof queryDesktopSnapshot;
  queryAXWindowsBatch?: typeof queryAXWindowsBatch;
}

const systemQueries: WindowDataQueries = {
  queryWindows,
  getRunningApplicationMetadata,
  queryAXWindows,
  getBrowserSummary,
  getBrowserWindows,
  getApplicationOrder,
  getRunningApplications,
  queryDesktopSnapshot,
  queryAXWindowsBatch,
};

const CACHE_KEY = "window-search-snapshot-v3";

interface SnapshotCache {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}

function readSnapshot(cache?: SnapshotCache | null): WindowSearchData | undefined {
  try {
    const raw = cache?.get(CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as WindowSearchData;
    if (parsed && Array.isArray(parsed.windows)) {
      const browserTabs = { ...parsed.browserTabs };
      for (const { browser } of tabSessions) delete browserTabs[browser.id];
      return { ...emptyWindowData(), ...parsed, browserTabs };
    }
  } catch {
    // A cache failure must not prevent live discovery.
  }
}

/** Keep progressive observations separate from the last completed cache entry. */
export function createWindowSearch({
  queries = systemQueries,
  cache,
}: { queries?: WindowDataQueries; cache?: SnapshotCache | null } = {}) {
  let committed = readSnapshot(cache);
  let data = committed ?? emptyWindowData();
  let isFromCache = committed !== undefined;
  const listeners = new Set<() => void>();
  let loading: AbortSignal | undefined;
  type Session = (typeof tabSessions)[number];
  const pending = new Set<Session>();
  const updatedDuringLoad = new Set<Session>();
  const recoveries = new Map<Session, AbortController>();
  let subscriptions: (() => void)[] | undefined;

  function publish(next: WindowSearchData, updates: Iterable<Session> = []) {
    // Each helper list is a complete observation. Keep desktop enrichment
    // from overwriting a more recent list published by a nested view.
    for (const session of updates) {
      const { id, appName } = session.browser;
      const live = session.snapshot();
      if (live === undefined || next.browserTabs[id] === live) continue;
      if (!next.windows.some((window) => window.app === appName)) continue;
      const browserTabs = { ...next.browserTabs };
      const browserCounts = { ...next.browserCounts };
      if (live !== null) {
        browserTabs[id] = live;
        browserCounts[id] = summarizeBrowserWindows(live);
      } else {
        delete browserTabs[id];
        delete browserCounts[id];
      }
      next = { ...next, browserTabs, browserCounts };
    }
    data = next;
    for (const listener of listeners) listener();
  }

  async function refreshSession(session: Session, parent?: AbortSignal) {
    pending.delete(session);
    const { browser, expired } = session;
    const native = data.windows.filter((window) => window.app === browser.appName);
    if (!native.length || !queries.getBrowserWindows || data.browserTabs[browser.id]) return;
    const controller = new AbortController();
    recoveries.set(session, controller);
    const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal;
    try {
      const windows = await queries.getBrowserWindows(browser, native, signal);
      if (signal.aborted || expired(windows) || data.browserTabs[browser.id] === windows) return;
      if (
        !sameNativeWindows(
          native,
          data.windows.filter((window) => window.app === browser.appName),
        )
      )
        return;
      publish({
        ...data,
        browserTabs: { ...data.browserTabs, [browser.id]: windows },
        browserCounts: { ...data.browserCounts, [browser.id]: summarizeBrowserWindows(windows) },
      });
    } catch (error) {
      if (!signal.aborted) console.error(`Failed to refresh ${browser.appName} tabs:`, error);
    } finally {
      if (recoveries.get(session) === controller) recoveries.delete(session);
    }
  }

  function observeSessions() {
    subscriptions ??= tabSessions.map((session) =>
      session.subscribe((event) => {
        if (loading) updatedDuringLoad.add(session);
        if (!data.windows.some((window) => window.app === session.browser.appName)) return;
        publish(data, [session]);
        if (event === "listed") return;
        pending.add(session);
        // An in-flight desktop snapshot must finish publishing before we replace its tabs.
        if (!loading) void refreshSession(session);
      }),
    );
  }

  function cancelRecoveries() {
    for (const controller of recoveries.values()) controller.abort();
    recoveries.clear();
  }

  function stopObservingIfIdle() {
    if (loading || listeners.size) return;
    cancelRecoveries();
    pending.clear();
    subscriptions?.forEach((unsubscribe) => unsubscribe());
    subscriptions = undefined;
  }

  function commit(snapshot: WindowSearchData) {
    committed = snapshot;
    try {
      cache?.set(CACHE_KEY, JSON.stringify(snapshot));
    } catch {
      // Keep the live snapshot when persistence is unavailable.
    }
  }

  function startApplicationPreview(signal: AbortSignal) {
    if (isFromCache || !queries.queryDesktopSnapshot || !queries.getRunningApplications) return;
    const controller = new AbortController();
    const pending = AbortSignal.any([signal, controller.signal]);
    const previous = data;
    let preview: WindowSearchData | undefined;
    void queries.getRunningApplications(pending).then(
      (applications) => {
        if (pending.aborted || !applications.length) return;
        preview = { ...emptyWindowData(), applications, isApplicationPreview: true };
        publish(preview);
      },
      () => {
        // The authoritative desktop request handles errors and retries.
      },
    );
    pending.addEventListener(
      "abort",
      () => {
        if (data === preview) publish(previous);
      },
      { once: true },
    );
    return controller;
  }

  async function load(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    // A failed desktop refresh cannot replace a running recovery. A
    // matching browser scan will share the recovery's in-flight request.
    loading = signal;
    updatedDuringLoad.clear();
    observeSessions();
    // Reopening a mounted command also leaves the previous desktop on screen until the first live result.
    isFromCache = data.windows.length > 0 || data.applications.length > 0;
    const preview = startApplicationPreview(signal);
    try {
      await loadWindowData(
        (next) => {
          if (!signal.aborted) {
            isFromCache = false;
            publish(next, updatedDuringLoad);
            preview?.abort();
          }
        },
        queries,
        data,
        signal,
      );
      signal.throwIfAborted();
      if (loading === signal && pending.size) {
        await Promise.all(Array.from(pending, (session) => refreshSession(session, signal)));
      }
    } catch (error) {
      // Native queries may fail after cancellation. Ignore that obsolete failure.
      signal.throwIfAborted();
      throw error;
    } finally {
      preview?.abort();
      if (loading === signal) {
        loading = undefined;
        updatedDuringLoad.clear();
        // Desktop failures should surface immediately. Recover invalidated
        // browser actions independently for views that are still mounted.
        if (listeners.size && !signal.aborted) {
          for (const session of pending) void refreshSession(session);
        }
      }
      stopObservingIfIdle();
    }
    signal.throwIfAborted();
    commit(data);
  }

  function removeWindow(target: Window) {
    for (const [{ browser }, controller] of recoveries) {
      if (target.app === browser.appName) controller.abort();
    }
    const withoutTarget = (snapshot: WindowSearchData) =>
      retainWindowData(
        snapshot,
        snapshot.windows.filter((window) => !sameWindow(window, target)),
      );
    publish(withoutTarget(data));
    // Prune only the last completed snapshot; never persist an in-flight partial observation.
    if (committed) commit(withoutTarget(committed));
  }

  return {
    getSnapshot: () => data,
    isFromCache: () => isFromCache,
    subscribe(listener: () => void) {
      listeners.add(listener);
      observeSessions();
      return () => {
        listeners.delete(listener);
        stopObservingIfIdle();
      };
    },
    load,
    removeWindow,
  };
}

function sameNativeWindows(before: Window[], after: Window[]): boolean {
  return (
    before.length === after.length &&
    after.every((window) => before.some((candidate) => candidate.id === window.id && candidate.pid === window.pid))
  );
}

/** Retain enrichment only while its native window/process identities still exist. */
function retainWindowData(
  previous: WindowSearchData,
  windows: Window[],
  applications = previous.applications,
): WindowSearchData {
  const browserTabs: WindowSearchData["browserTabs"] = {};
  const browserCounts: WindowSearchData["browserCounts"] = {};
  const browsers = new Map(
    windows.flatMap((window) => {
      const browser = getBrowserByAppName(window.app);
      return browser ? [[browser.id, browser] as const] : [];
    }),
  );
  for (const [id, browser] of browsers) {
    const retained = retainBrowserSnapshot(
      createBrowserSnapshot(browser, {
        nativeWindows: previous.windows,
        windows: previous.browserTabs[id],
        summary: previous.browserCounts[id],
      }),
      windows,
    );
    if (retained.windows !== undefined) browserTabs[id] = retained.windows;
    if (retained.summary !== undefined) browserCounts[id] = retained.summary;
  }
  const pids = new Set([...windows.map((window) => window.pid), ...applications.map((app) => app.pid)]);
  const axWindowsByPid = Object.fromEntries(
    Object.entries(previous.axWindowsByPid).filter(
      ([pid]) =>
        pids.has(Number(pid)) &&
        sameNativeWindows(
          previous.windows.filter((window) => window.pid === Number(pid)),
          windows.filter((window) => window.pid === Number(pid)),
        ),
    ),
  );
  return { ...previous, windows, applications, browserTabs, browserCounts, axWindowsByPid };
}

/** Publish the native list first. Each optional query enriches it independently. */
export async function loadWindowData(
  publish: (data: WindowSearchData) => void,
  queries: WindowDataQueries = systemQueries,
  previous: WindowSearchData = emptyWindowData(),
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  let windows: Window[];
  let preloadedApplications: RunningAppMetadata[] | undefined;
  if (queries.queryDesktopSnapshot) {
    const desktop = await queries.queryDesktopSnapshot(signal);
    windows = desktop.windows;
    preloadedApplications = desktop.applications;
  } else {
    windows = await queries.queryWindows(signal);
  }
  signal?.throwIfAborted();

  const initialMetadata: Record<number, RunningAppMetadata> = {};
  const byPid = new Map<number, Window[]>();
  const browsers = new Map<string, NonNullable<ReturnType<typeof getBrowserByAppName>>>();
  const browserWindowsById = new Map<string, Window[]>();

  for (const window of windows) {
    const processWindows = byPid.get(window.pid) ?? [];
    processWindows.push(window);
    byPid.set(window.pid, processWindows);

    if (
      initialMetadata[window.pid] === undefined &&
      (window.bundlePath !== undefined || window.localizedName !== undefined)
    ) {
      initialMetadata[window.pid] = {
        pid: window.pid,
        bundlePath: window.bundlePath,
        localizedName: window.localizedName,
      };
    }

    const browser = getBrowserByAppName(window.app);
    if (browser) {
      browsers.set(browser.id, browser);
      const list = browserWindowsById.get(browser.id) ?? [];
      list.push(window);
      browserWindowsById.set(browser.id, list);
    }
  }

  let snapshot: WindowSearchData = {
    ...retainWindowData(previous, windows, preloadedApplications),
    metadataByPid: initialMetadata,
  };
  publish(snapshot);

  function update(data: Partial<WindowSearchData>) {
    signal?.throwIfAborted();
    snapshot = { ...snapshot, ...data };
    publish(snapshot);
  }

  const missingMetadataPids = [...byPid.keys()].filter((pid) => initialMetadata[pid] === undefined);

  async function loadAXWindows(pid: number) {
    let axWindows: AXWindow[] | null;
    try {
      signal?.throwIfAborted();
      axWindows = await queries.queryAXWindows(pid, signal);
    } catch (error) {
      signal?.throwIfAborted();
      console.error(`Failed to query AX windows for PID ${pid}:`, error);
      axWindows = null;
    }
    update({ axWindowsByPid: { ...snapshot.axWindowsByPid, [pid]: axWindows } });
  }

  async function loadAXWindowsGroup(pids: number[]) {
    if (pids.length === 0) return;
    if (!queries.queryAXWindowsBatch) {
      await Promise.all(pids.map(loadAXWindows));
      return;
    }
    let resolved: Record<number, AXWindow[] | null>;
    try {
      signal?.throwIfAborted();
      resolved = await queries.queryAXWindowsBatch(pids, signal);
    } catch (error) {
      signal?.throwIfAborted();
      console.error("Failed to query AX windows:", error);
      resolved = Object.fromEntries(pids.map((pid) => [pid, null]));
    }
    update({ axWindowsByPid: { ...snapshot.axWindowsByPid, ...resolved } });
  }

  async function loadApplications() {
    if (preloadedApplications !== undefined || !queries.getRunningApplications) return;
    try {
      signal?.throwIfAborted();
      const applications = await queries.getRunningApplications(signal);
      signal?.throwIfAborted();
      const livePids = new Set([...byPid.keys(), ...applications.map((app) => app.pid)]);
      update({
        applications,
        axWindowsByPid: Object.fromEntries(
          Object.entries(snapshot.axWindowsByPid).filter(([pid]) => livePids.has(Number(pid))),
        ),
      });
      const windowlessPids = applications.filter((app) => !byPid.has(app.pid)).map((app) => app.pid);
      await loadAXWindowsGroup(windowlessPids);
    } catch (error) {
      signal?.throwIfAborted();
      console.error("Failed to resolve running applications:", error);
    }
  }

  async function loadApplicationOrder() {
    if (!queries.getApplicationOrder) return;
    try {
      signal?.throwIfAborted();
      update({ applicationOrder: await queries.getApplicationOrder(signal) });
    } catch (error) {
      signal?.throwIfAborted();
      console.error("Failed to resolve application order:", error);
    }
  }

  async function loadMetadata() {
    if (missingMetadataPids.length === 0) return;
    try {
      signal?.throwIfAborted();
      const resolved = await queries.getRunningApplicationMetadata(missingMetadataPids, signal);
      update({ metadataByPid: { ...snapshot.metadataByPid, ...resolved } });
    } catch (error) {
      signal?.throwIfAborted();
      console.error("Failed to resolve application metadata:", error);
    }
  }

  async function loadBrowserTabs(browser: NonNullable<ReturnType<typeof getBrowserByAppName>>) {
    const native = browserWindowsById.get(browser.id);
    try {
      signal?.throwIfAborted();
      if (!queries.getBrowserWindows) {
        const summary = await queries.getBrowserSummary(browser, native, signal);
        update({ browserCounts: { ...snapshot.browserCounts, [browser.id]: summary } });
        return;
      }
      // Publish the cheap window count first, preserving any valid cached summary.
      if (native && native.length > 1 && native.every((window) => window["has-ax-reference"] !== false)) {
        const summary = snapshot.browserCounts[browser.id] ?? { windows: native.length };
        update({ browserCounts: { ...snapshot.browserCounts, [browser.id]: summary } });
      }
      const windows = await queries.getBrowserWindows(browser, native, signal);
      update({
        browserCounts: { ...snapshot.browserCounts, [browser.id]: summarizeBrowserWindows(windows) },
        browserTabs: { ...snapshot.browserTabs, [browser.id]: windows },
      });
    } catch (error) {
      signal?.throwIfAborted();
      console.error(`Failed to load ${browser.appName} tabs:`, error);
    }
  }

  const fallbackPids = [...byPid]
    .filter(([, processWindows]) =>
      processWindows.some((window) => window["has-ax-reference"] === false && !getBrowserByAppName(window.app)),
    )
    .map(([pid]) => pid);
  const windowlessPids = preloadedApplications
    ? preloadedApplications.filter((app) => !byPid.has(app.pid)).map((app) => app.pid)
    : [];
  const initialAXPids = [...new Set([...fallbackPids, ...windowlessPids])];
  await Promise.all([
    loadApplications(),
    loadApplicationOrder(),
    loadMetadata(),
    ...[...browsers.values()].map(loadBrowserTabs),
    loadAXWindowsGroup(initialAXPids),
  ]);
}
