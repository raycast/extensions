import { showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GroveConfig } from "../core/config";
import { LaunchHistory } from "../core/index/history";
import { loadState, refreshIndex, RefreshResult } from "../core/index/service";
import { emptySnapshot, IndexSnapshot } from "../core/index/snapshot";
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

/** How long to wait for another command's full scan before giving up on it. */
const LOCK_WAIT_SECONDS = 120;

/**
 * Grove's data for a view command. The saved index is shown at once; then the index is brought
 * up to date in the background (a full scan when needed, else only the worktrees that changed)
 * and the tool lookup is refreshed when it is old.
 */
export function useGrove(): Grove {
  const [state, setState] = useState<State>(initialState);
  const [isLoading, setIsLoading] = useState(true);
  const busy = useRef(false);
  const mounted = useRef(true);

  const refresh = useCallback(async (mode: "auto" | "full") => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setIsLoading(true);
    const dir = dataDir();
    const log = groveLog();
    const toast =
      mode === "full" ? await showToast({ style: Toast.Style.Animated, title: "Rescanning the catalog…" }) : undefined;
    try {
      const machine = loadMachineTools(dir, { force: mode === "full" }).then(
        (m) => mounted.current && setState((s) => ({ ...s, machine: m })),
        (e) => log.error("Looking up tools failed", e),
      );
      const includeVsRecent = preferences().includeVsRecent;
      let result: RefreshResult = await refreshIndex(dir, { mode, includeVsRecent });
      for (let i = 0; result.action === "locked" && i < LOCK_WAIT_SECONDS && mounted.current; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        result = await refreshIndex(dir, { mode: "auto", includeVsRecent });
      }
      if (result.action !== "unchanged") {
        log.write(`Refresh (${mode}, on open): ${result.action}, ${describeRefresh(result)}`);
      }
      if (mounted.current) {
        setState((s) => ({
          ...s,
          config: result.config,
          problems: result.problems,
          // Unchanged: keep the snapshot already shown, so the search index is not rebuilt.
          snapshot: result.action === "unchanged" && s.snapshot ? s.snapshot : result.snapshot,
        }));
      }
      await machine;
      if (toast) {
        toast.style = result.action === "locked" ? Toast.Style.Failure : Toast.Style.Success;
        toast.title =
          result.action === "locked" ? "Another scan is still running" : `Indexed ${describeRefresh(result)}`;
      }
    } catch (error) {
      log.error(`Refresh (${mode}) failed`, error);
      if (toast) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not refresh the index";
        toast.message = errorText(error);
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not refresh the index",
          message: errorText(error),
        });
      }
    } finally {
      busy.current = false;
      if (mounted.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh("auto");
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
  const rescan = useCallback(() => void refresh("full"), [refresh]);

  return { ...state, index, history, environment, isLoading, rescan };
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
