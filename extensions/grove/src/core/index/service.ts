import { ConfigLoadResult, GroveConfig, loadConfig } from "../config";
import { ScanOptions } from "../scanner";
import { readVsRecent, VsRecentItem } from "../vs/recent";
import { computeFingerprint, IndexBuilder } from "./builder";
import { checkFreshness, hasChanges } from "./freshness";
import { IndexSnapshot } from "./snapshot";
import { IndexStore } from "./store";

/** A snapshot older than this gets a full rescan when Grove opens. */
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
  /** "full" always rescans; "auto" rescans when needed and otherwise applies a freshness check. */
  mode: "auto" | "full";
  includeVsRecent: boolean;
  /** Defaults to reading Visual Studio's settings on Windows. */
  readVsRecent?: () => VsRecentItem[];
  now?: number;
}

export type RefreshAction =
  /** grove.json can't be used; the saved index is left as it is. */
  | "noConfig"
  /** Nothing changed on disk. */
  | "unchanged"
  /** Changed worktrees were rescanned. */
  | "updated"
  /** Everything was rescanned. */
  | "full"
  /** Another command is running a full scan. */
  | "locked";

export interface RefreshResult extends GroveState {
  action: RefreshAction;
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
    now - snapshot.builtMs > MAX_CACHE_AGE_MS
  );
}

/**
 * Brings the saved index up to date: a full scan when there is none, the config changed, it is
 * older than six hours or `mode` is "full"; otherwise the freshness check and an update of the
 * worktrees that changed. The result is saved before it is returned.
 */
export async function refreshIndex(dataDir: string, options: RefreshOptions): Promise<RefreshResult> {
  const started = performance.now();
  const store = new IndexStore(dataDir);
  const state = loadState(dataDir);
  const done = (action: RefreshAction, snapshot = state.snapshot): RefreshResult => ({
    ...state,
    snapshot,
    action,
    elapsedMs: performance.now() - started,
  });
  if (state.config === null) {
    return done("noConfig");
  }

  const vsRecent = options.includeVsRecent
    ? (options.readVsRecent ?? (process.platform === "win32" ? () => readVsRecent() : undefined))
    : undefined;
  const builder = new IndexBuilder(state.config, { vsRecent, scan: options });
  const full =
    options.mode === "full" || needsFullScan(state.snapshot, state.config, vsRecent !== undefined, options.now);
  const report = full ? null : checkFreshness(state.snapshot!);

  if (full || report!.needsFullRebuild) {
    const release = store.tryLock();
    if (!release) {
      return done("locked");
    }
    try {
      const snapshot = await builder.buildFull();
      store.save(snapshot);
      return done("full", snapshot);
    } finally {
      release();
    }
  }

  if (!hasChanges(report!)) {
    return done("unchanged");
  }
  const snapshot = await builder.update(state.snapshot!, report!);
  store.save(snapshot);
  return done("updated", snapshot);
}
