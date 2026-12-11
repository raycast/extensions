import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { plural } from "../core/browse";
import { GroveConfig } from "../core/config";
import { LaunchHistory } from "../core/index/history";
import { loadState, refreshIndex } from "../core/index/service";
import { emptySnapshot, IndexSnapshot } from "../core/index/snapshot";
import { IndexStore } from "../core/index/store";
import { GroveLog } from "../core/log";
import { loadMachineTools, MachineTools, readMachineTools } from "../core/launch/machine";
import { LaunchEnvironment } from "../core/launch/model";
import { findTools } from "../core/launch/tools";
import { SearchIndex } from "../core/search";
import { dataDir, describeRefresh, errorText, groveLog, preferences } from "./grove";

interface State {
  config: GroveConfig | null;
  problems: string[];
  snapshot: IndexSnapshot | null;
  machine: MachineTools | null;
}

export interface Grove extends State {
  index: SearchIndex;
  history: LaunchHistory;
  environment: LaunchEnvironment;
  isLoading: boolean;
  /** Full rescan, with a toast. */
  rescan: () => void;
}

/** Why a view asks the Refresh Grove Index command for a full scan (passed as its launch context). */
export type ScanReason = "open" | "rescan";

/** How long a view waits for a requested scan to start before it gives up on it. */
const SCAN_START_WAIT_MS = 15_000;
/** The longest a view waits for a scan to save the index. The scan itself goes on regardless. */
const SCAN_WAIT_MS = 5 * 60_000;

/**
 * Grove's data for a view command. The saved index is shown at once; then the worktrees that
 * changed are updated (new worktrees, branch switches, commits), and the tool lookup is
 * refreshed when it is old. When a full scan is due, the Refresh Grove Index command runs it in
 * the background, so it finishes even when the window closes, and the view shows the new index
 * as soon as it is saved.
 */
export function useGrove(): Grove {
  const [state, setState] = useState<State>(initialState);
  const [isLoading, setIsLoading] = useState(true);
  const busy = useRef(false);
  const mounted = useRef(true);

  const refresh = useCallback(async (reason: ScanReason) => {
    if (busy.current) {
      if (reason === "rescan") {
        await showToast({ style: Toast.Style.Animated, title: "Grove is already refreshing" });
      }
      return;
    }
    busy.current = true;
    setIsLoading(true);
    const dir = dataDir();
    const log = groveLog();
    const toast =
      reason === "rescan"
        ? await showToast({ style: Toast.Style.Animated, title: "Rescanning the catalog…" })
        : undefined;
    const fail = async (title: string, message?: string) => {
      if (toast) {
        toast.style = Toast.Style.Failure;
        toast.title = title;
        toast.message = message;
      } else {
        await showToast({ style: Toast.Style.Failure, title, message });
      }
    };
    try {
      const machine = loadMachineTools(dir).then(
        (m) => mounted.current && setState((s) => ({ ...s, machine: m })),
        (e) => log.error("Looking up tools failed", e),
      );
      const result = await refreshIndex(dir, { mode: "quick", includeVsRecent: preferences().includeVsRecent });
      if (result.action !== "unchanged") {
        log.write(`Refresh (on open): ${result.action}, ${describeRefresh(result)}`);
      }
      if (mounted.current) {
        setState((s) => ({
          ...s,
          config: result.config,
          problems: result.problems,
          // The same snapshot as shown: keep it, so the search index is not rebuilt.
          snapshot: s.snapshot && result.snapshot?.builtMs === s.snapshot.builtMs ? s.snapshot : result.snapshot,
        }));
      }
      await machine;

      if (result.config === null) {
        if (toast) {
          await fail("grove.json can't be used", result.problems.join("\n"));
        }
        return;
      }
      if (reason === "open" && !result.fullScanDue) {
        return;
      }
      const outcome = await scanInBackground(reason, () => mounted.current, log);
      if (outcome === "saved" && mounted.current) {
        const fresh = initialState();
        setState(fresh);
        if (toast) {
          toast.style = Toast.Style.Success;
          toast.title = `Indexed ${plural(fresh.snapshot?.items.length ?? 0, "item")}`;
        }
      } else if (outcome === "stopped") {
        await fail("The scan stopped without saving", "grove.log says why.");
      } else if (outcome === "slow" && toast) {
        toast.style = Toast.Style.Success;
        toast.title = "Still scanning in the background";
      }
    } catch (error) {
      log.error(`Refresh (${reason}) failed`, error);
      await fail("Could not refresh the index", errorText(error));
    } finally {
      busy.current = false;
      if (mounted.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh("open");
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  const index = useMemo(() => new SearchIndex(state.snapshot ?? emptySnapshot()), [state.snapshot]);
  const history = useMemo(() => new LaunchHistory(dataDir()).load(), []);
  const environment = useMemo<LaunchEnvironment>(
    () => ({
      platform: process.platform,
      visualStudios: state.machine?.visualStudios ?? [],
      preferredVisualStudio: preferences().preferredVisualStudio,
      // Before the first lookup is saved, the quick part of it (no vswhere) will do.
      tools: state.machine?.tools ?? findTools(),
    }),
    [state.machine],
  );
  const rescan = useCallback(() => void refresh("rescan"), [refresh]);

  return { ...state, index, history, environment, isLoading, rescan };
}

/**
 * Has the Refresh Grove Index command run a full scan in the background, then waits, while
 * `isOpen()`, until it saves the index: "saved". "stopped": no scan is running and none saved
 * (it failed, or never started). "slow": still running after {@link SCAN_WAIT_MS}. "closed":
 * the view closed first; the scan goes on.
 */
async function scanInBackground(
  reason: ScanReason,
  isOpen: () => boolean,
  log: GroveLog,
): Promise<"saved" | "stopped" | "slow" | "closed"> {
  const dir = dataDir();
  const store = new IndexStore(dir);
  const before = store.savedMs();
  try {
    await launchCommand({ name: "refresh-index", type: LaunchType.Background, context: { reason } });
  } catch (error) {
    // The command is turned off in Raycast's settings: scan here, and hope the view stays open.
    log.error("Starting Refresh Grove Index failed; scanning in the view instead", error);
    const result = await refreshIndex(dir, { mode: "full", includeVsRecent: preferences().includeVsRecent });
    log.write(`Refresh (${reason}, in the view): ${result.action}, ${describeRefresh(result)}`);
    return result.action === "full" ? "saved" : "stopped";
  }
  const started = Date.now();
  let running = false;
  while (isOpen()) {
    await new Promise((r) => setTimeout(r, 500));
    // The scan saves before it lets go of the lock, so a new index shows here first.
    if (store.savedMs() !== before) {
      return "saved";
    }
    if (store.isLocked()) {
      running = true;
    } else if (running || Date.now() - started > SCAN_START_WAIT_MS) {
      return "stopped";
    }
    if (Date.now() - started > SCAN_WAIT_MS) {
      return "slow";
    }
  }
  return "closed";
}

function initialState(): State {
  const dir = dataDir();
  try {
    return { ...loadState(dir), machine: readMachineTools(dir) };
  } catch (error) {
    groveLog().error("Loading the saved state failed", error);
    return { config: null, problems: [errorText(error)], snapshot: null, machine: null };
  }
}
