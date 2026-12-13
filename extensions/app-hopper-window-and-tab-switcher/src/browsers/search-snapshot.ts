import { OSA_TIMEOUT_MS } from "../helpers/applescript";
import type { Window } from "../windows";
import { attachSearchBridge, readSearchBridge } from "./search-bridge";
import {
  offerSearchTabs,
  rememberSearchTabs,
  searchSessionSnapshot,
  searchSessionVersion,
  searchViewSnapshot,
} from "./search-session";
import { createScanPool } from "./shared-scan";
import { withNativeWindowState } from "./snapshot";
import type { BrowserConfig, BrowserWindow } from "./types";

/** The desktop omits appPath, and separate Swift processes encode window fields in different orders. */
export function searchScanKey(browser: BrowserConfig, windows: Window[]) {
  const path = browser.appPath ?? windows[0]?.bundlePath;
  const inputs = windows.map((win) => [
    win.bundlePath,
    win.pid,
    win.id,
    win.subrole,
    win.space,
    win.title,
    win.documentUrl,
    win.isHidden,
    win.isMinimized,
  ]);
  // Never join a dying session's pending scan from its own exit notification.
  return JSON.stringify([searchSessionVersion(), browser.id, browser.appName, path, inputs]);
}

const bridgeReads = createScanPool<Awaited<ReturnType<typeof readSearchBridge>>>();

// Only list observations may join. Focus always re-reads the original port after a Space change.
function readBridge(browser: BrowserConfig, windows: Window[], signal?: AbortSignal) {
  const pid = windows[0]?.pid;
  if (!pid || windows.some((win) => win.pid !== pid)) return Promise.resolve([]);
  return bridgeReads(searchScanKey(browser, windows), signal, (shared) => readSearchBridge(pid, shared)).catch(
    () => [],
  ); // The concurrent native scan owns cancellation and errors.
}

/** A single-window hint may start a live bridge query, never a native scan. */
export function withEarlySearchTabs(
  browser: BrowserConfig,
  owner: Window | undefined,
  complete: Promise<BrowserWindow[]>,
  signal?: AbortSignal,
) {
  if (signal?.aborted || !owner || owner.app !== browser.appName || searchViewSnapshot() !== undefined) return complete;
  if (browser.appPath && owner.bundlePath && owner.bundlePath !== browser.appPath) return complete;
  if (owner.subrole && owner.subrole !== "AXStandardWindow") return complete;
  const version = searchSessionVersion();
  const pending = new AbortController();
  const wait = signal ? AbortSignal.any([signal, pending.signal]) : pending.signal;
  let clear: (() => void) | undefined;
  void readBridge(browser, [owner], wait).then((rows) => {
    if (wait.aborted || rows.length !== 1) return;
    clear = offerSearchTabs([{ id: String(owner.id), title: owner.title, ...rows[0] }], version, [owner]);
  });
  return complete.finally(() => {
    pending.abort();
    clear?.();
  });
}

type ReadNative = (counts: Map<string, number>) => Promise<BrowserWindow[]>;

async function readSpaces(read: ReadNative, counts: Map<string, number>, signal?: AbortSignal) {
  const started = performance.now();
  try {
    return await read(counts);
  } catch (error) {
    signal?.throwIfAborted();
    const timedOut = error instanceof Error && "code" in error && error.code === -1712;
    if (!timedOut || performance.now() - started >= OSA_TIMEOUT_MS / 2) throw error;
    // Rejoin the helper queue once so a pending focus runs before the retry.
    return read(counts);
  }
}

export async function readSearchSnapshot(
  browser: BrowserConfig,
  native: Window[],
  read: ReadNative,
  signal?: AbortSignal,
) {
  const version = searchSessionVersion();
  const pending = new AbortController();
  const wait = signal ? AbortSignal.any([signal, pending.signal]) : pending.signal;
  const bridge = readBridge(browser, native, wait);
  try {
    const counts = new Map<string, number>();
    const windows = await readSpaces(read, counts, signal);
    signal?.throwIfAborted();
    const before = searchSessionSnapshot();
    const rows = await bridge;
    signal?.throwIfAborted();
    // A newer Swift response can overtake this scan while its port is slow.
    const latest = searchSessionSnapshot();
    if (latest && latest !== before && version === searchSessionVersion()) return latest;
    const snapshot = withNativeWindowState(attachSearchBridge(windows, native, rows, counts), native);
    rememberSearchTabs(snapshot, version, native);
    return snapshot;
  } finally {
    pending.abort();
  }
}
