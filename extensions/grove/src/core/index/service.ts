import { ConfigLoadResult, GroveConfig, loadConfig } from "../config";
import { ScanOptions } from "../scanner";
import { readVsRecent, VsRecentItem } from "../vs/recent";
import { computeFingerprint, IndexBuilder } from "./builder";
import { checkFreshness, hasChanges } from "./freshness";
import { IndexSnapshot, lastFullScan } from "./snapshot";
import { IndexStore } from "./store";

/** When the last full scan is older than this, Grove runs one when it opens. */
export const MAX_CACHE_AGE_MS = 6 * 60 * 60_000;

export interface GroveState extends ConfigLoadResult {
  /** The saved snapshot, or null before the first scan. */
  snapshot: IndexSnapshot | null;
}

/** Reads grove.json (creating it on first run) and the saved index, synchronously. */
export function loadState(dataDir: string): GroveState {
  return { ...loadConfig(dataDir), snapshot: new IndexStore(dataDir).load() };
}

export interface RefreshOptions extends ScanOptions {
  /**
   * "quick", for a view that opens: the freshness check and an update of the worktrees that
   * changed, never a full scan; the result says when one is due. "full": a full scan.
   */
  mode: "quick" | "full";
  includeVsRecent: boolean;
  /** Defaults to reading Visual Studio's settings on Windows. */
  readVsRecent?: () => VsRecentItem[];
  now?: number;
}

export type RefreshAction =
  /** grove.json can't be used; the saved index is left as it is. */
  | "noConfig"
  /** The saved index was left as it is: nothing changed, or only a full scan can update it. */
  | "unchanged"
  /** Changed worktrees were rescanned. */
  | "updated"
  /** Everything was rescanned. */
  | "full"
  /** Another command is running a full scan. */
  | "locked";

export interface RefreshResult extends GroveState {
  action: RefreshAction;
  /**
   * After a quick refresh: a full scan is needed, because there is no index yet, grove.json or
   * a catalog folder changed, or the last full scan is over six hours old.
   */
  fullScanDue: boolean;
  elapsedMs: number;
}

/** Whether `snapshot` needs a full scan with this config. */
export function needsFullScan(
  snapshot: IndexSnapshot | null,
  config: GroveConfig,
  includeVsRecent: boolean,
  now = Date.now(),
): boolean {
  return (
    snapshot === null ||
    snapshot.configFingerprint !== computeFingerprint(config, includeVsRecent) ||
    now - lastFullScan(snapshot) > MAX_CACHE_AGE_MS
  );
}

/**
 * Brings the saved index up to date and saves the result before returning it. A full scan
 * runs only in "full" mode: a view can be unloaded at any moment (Raycast does so when its
 * window closes), so it leaves full scans to the Refresh Grove Index command.
 */
export async function refreshIndex(dataDir: string, options: RefreshOptions): Promise<RefreshResult> {
  const started = performance.now();
  const store = new IndexStore(dataDir);
  const savedMs = store.savedMs();
  const state = loadState(dataDir);
  const done = (action: RefreshAction, fullScanDue: boolean, snapshot = state.snapshot): RefreshResult => ({
    ...state,
    snapshot,
    action,
    fullScanDue,
    elapsedMs: performance.now() - started,
  });
  if (state.config === null) {
    return done("noConfig", false);
  }

  const vsRecent = options.includeVsRecent
    ? (options.readVsRecent ?? (process.platform === "win32" ? () => readVsRecent() : undefined))
    : undefined;
  const builder = new IndexBuilder(state.config, { vsRecent, scan: options });

  if (options.mode === "full") {
    const release = store.tryLock();
    if (!release) {
      return done("locked", false);
    }
    try {
      const snapshot = await builder.buildFull();
      store.save(snapshot);
      return done("full", false, snapshot);
    } finally {
      release();
    }
  }

  const due = needsFullScan(state.snapshot, state.config, vsRecent !== undefined, options.now);
  if (state.snapshot === null || state.snapshot.configFingerprint !== computeFingerprint(state.config, !!vsRecent)) {
    return done("unchanged", true);
  }
  const report = checkFreshness(state.snapshot);
  if (report.needsFullRebuild) {
    // A catalog folder changed (a clone was added or removed). Only a full scan finds what is
    // new, and an update would stamp the folder again and hide the change.
    return done("unchanged", true);
  }
  if (!hasChanges(report)) {
    return done("unchanged", due);
  }
  const snapshot = await builder.update(state.snapshot, report);
  if (store.savedMs() !== savedMs) {
    // A full scan saved a newer index meanwhile: keep that one.
    return done("unchanged", due, store.load());
  }
  store.save(snapshot);
  return done("updated", due, snapshot);
}
