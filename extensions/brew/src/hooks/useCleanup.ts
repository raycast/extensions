/**
 * State for Clean Up: scan, confirm, run, and keep the outcome on screen.
 *
 * `usePromise`, not a cached variant: a remembered list would offer to delete
 * things that are already gone.
 */

import { existsSync } from "node:fs";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  actionsLogger,
  brewCleanup,
  brewCleanupPreview,
  brewIdentifier,
  brewCleanupScan,
  confirmAndRun,
  copyLogsAction,
  ensureError,
  execBrewWithProgress,
  formatCount,
  isAbortError,
  isBrewLockError,
  kegTap,
  markOutdatedSnapshotDirty,
  planCleanup,
  showActionToast,
  singleCleanupProblem,
  showBrewFailureToast,
  upgradeSkipReason,
  type BlockedKeg,
  type CleanupItem,
  type CleanupResult,
  type CleanupScan,
  type CleanupSkip,
} from "../utils";
import { formatBrewSize } from "../utils/brew/dry-run";
import { loadCleanupSkips, setCleanupSkip } from "../utils/cleanupSkips";

/** How often a run repaints the list. brew can print hundreds of lines a second. */
const REPAINT_MS = 200;

interface ReviewData extends CleanupScan {
  /** The choice this list was scanned for; it must not be run as the other one. */
  pruneAll: boolean;
  /** Which scan this is. A list from before a run offers things already gone. */
  generation: number;
  /** Formulae the user chose to skip. */
  skips: string[];
}

export interface CleanupRun {
  items: CleanupItem[];
  /** Ids brew has started removing, in order. The last one is still going. */
  started: string[];
  /** The ones that are really gone: brew says "Removing" before it tries. */
  removed: string[];
}

export interface CleanupOutcome extends CleanupResult {
  blocked: BlockedKeg[];
}

export function useCleanup(pruneAll: boolean) {
  const abortable = useRef<AbortController>(null);
  const toastRun = useRef(0);
  // A re-scan after a run must not cover the toast that reports the run.
  const quietScan = useRef(false);
  // One thing at a time: a cleanup, an upgrade or a permission fix, from its confirmation on.
  const running = useRef(false);
  const [generation, setGeneration] = useState(0);
  const [run, setRun] = useState<CleanupRun>();
  const [upgrading, setUpgrading] = useState(false);
  // From a single-package check to its answer, so a skip saved meanwhile cannot miss the plan.
  const [previewing, setPreviewing] = useState(false);
  const [outcome, setOutcome] = useState<CleanupOutcome>();
  const runAbort = useRef<AbortController | undefined>(undefined);

  // Leaving the command must stop brew rather than leave it deleting unseen.
  useEffect(() => () => runAbort.current?.abort(), []);

  const scan = usePromise(
    async (prune: boolean, scanGeneration: number): Promise<ReviewData> => {
      const mine = ++toastRun.current;
      const quiet = quietScan.current;
      quietScan.current = false;
      const progress = quiet
        ? undefined
        : await showToast({ style: Toast.Style.Animated, title: "Finding items to clean up…" });
      const clearProgress = () => {
        if (toastRun.current !== mine) return; // superseded: the toast is not ours
        progress?.hide().catch((err) => actionsLogger.log("Failed to hide cleanup scan toast", err));
      };
      try {
        const skips = await loadCleanupSkips();
        const result = await brewCleanupScan(prune, skips, abortable.current?.signal);
        clearProgress();
        return { ...result, pruneAll: prune, generation: scanGeneration, skips };
      } catch (err) {
        if (isAbortError(err)) clearProgress(); // a real failure gets its own toast
        throw err;
      }
    },
    [pruneAll, generation],
    {
      abortable,
      onError: async (error) => {
        await showBrewFailureToast("Couldn't Find Items to Clean Up", error);
      },
    },
  );

  const { mutate } = scan;
  const data = scan.data?.pruneAll === pruneAll && scan.data.generation === generation ? scan.data : undefined;
  const ready = data !== undefined && !scan.isLoading && !scan.error && !run && !upgrading && !previewing;

  const rescan = useCallback((quiet = false) => {
    quietScan.current = quiet;
    setOutcome(undefined);
    setGeneration((previous) => previous + 1);
  }, []);

  const cleanUp = useCallback(
    async (only?: string) => {
      if (!data || !ready || running.current) return;
      running.current = true;
      try {
        let items = data.items;
        const exempt = [...data.skips, ...data.blocked.map((keg) => keg.name)];
        if (only) {
          setPreviewing(true);
          const checking = await showToast({ style: Toast.Style.Animated, title: `Checking ${only}…` });
          try {
            items = await brewCleanupPreview(pruneAll, only, exempt);
          } catch (err) {
            await showBrewFailureToast(`Couldn't Check ${only}`, ensureError(err));
            return;
          }
          const problem = singleCleanupProblem(items, data.blocked, data.skips, only);
          if (problem) {
            await showToast({ style: Toast.Style.Failure, title: `Can't Clean Up ${only} Alone`, message: problem });
            return;
          }
          await checking.hide();
        }
        const plan = planCleanup(items, data.blocked);
        if (!(await confirmAlert(confirmation(plan, data, only)))) return;

        const toast = showActionToast({ title: "Cleaning up…", cancelable: true });
        runAbort.current = toast.abort;
        const started: CleanupItem[] = [];
        let painted = 0;
        const paint = () => {
          if (started.length === painted) return;
          painted = started.length;
          setRun({
            items: plan.items,
            started: started.map((item) => item.id),
            // A pruned folder stays, so there is nothing to look for.
            removed: started
              .slice(0, -1)
              .filter((item) => item.pruned || (item.path && !existsSync(item.path)))
              .map((item) => item.id),
          });
          const last = started[started.length - 1];
          const label = [last.name, last.version].filter(Boolean).join(" ");
          // brew can remove things its dry run did not list, so never "66 of 65".
          toast.updateMessage(`${label} (${painted} of ${Math.max(painted, plan.items.length)})`);
        };
        setRun({ items: plan.items, started: [], removed: [] });
        const timer = setInterval(paint, REPAINT_MS);

        try {
          const result = await brewCleanup({
            pruneAll,
            exempt,
            only,
            expected: plan.items,
            onRemoving: (item) => started.push(item),
            cancel: toast.abort?.signal,
          });
          clearInterval(timer);

          const done = result.freed
            ? `Freed ${result.freed}`
            : `Cleaned up ${formatCount(result.removed.length, "item")}`;
          const left = result.denied.length + result.failed.length;
          const attention = only ? left : data.blocked.length + left;
          if (attention > 0) {
            await showToast({
              style: Toast.Style.Failure,
              title: done,
              message: `${formatCount(attention, "item")} ${attention === 1 ? "needs" : "need"} attention`,
              primaryAction: copyLogsAction(result.log),
            });
          } else {
            await toast.showSuccessHUD(done);
          }
          if (only) rescan(true);
          else {
            // The run left blocked formulae out, so what brew said about them comes from the scan.
            const kept = data.skipped.filter((skip) => data.blocked.some((keg) => keg.name === skip.name));
            setOutcome({
              ...result,
              skipped: [...kept, ...result.skipped],
              blocked: [...data.blocked, ...result.denied],
            });
          }
        } catch (err) {
          clearInterval(timer);
          const error = ensureError(err);
          if (isAbortError(error)) {
            await showToast({
              style: Toast.Style.Failure,
              title: "Cleanup Canceled",
              message: `${formatCount(started.length, "item")} cleaned up or in progress`,
            });
          } else {
            await showBrewFailureToast("Cleanup Failed", error);
          }
          // Another brew held the lock from the start, so nothing changed and the
          // list still stands. A lock met later on comes after some removals.
          if (!isBrewLockError(error) || started.length > 0) rescan(true);
        } finally {
          clearInterval(timer);
          runAbort.current = undefined;
          setRun(undefined);
        }
      } finally {
        running.current = false;
        setPreviewing(false);
      }
    },
    [data, ready, pruneAll, rescan],
  );

  /** Install the current version, which is what makes brew let go of the old one. */
  const upgrade = useCallback(
    async (skip: CleanupSkip) => {
      if (running.current) return;
      running.current = true;
      const controller = new AbortController();
      runAbort.current = controller;
      let started = false;
      try {
        const target = brewIdentifier({ name: skip.name, tap: await kegTap(skip.path) });
        await confirmAndRun([`brew upgrade --formula ${target}`], {
          title: `Upgrade ${skip.name}?`,
          confirmTitle: "Upgrade",
          showCommands: false,
          message: `Homebrew keeps ${skip.name} ${skip.version} until the current version is installed.`,
          labels: {
            progress: `Upgrading ${skip.name}`,
            success: `Upgraded ${skip.name}`,
            failure: `Couldn't Upgrade ${skip.name}`,
          },
          cancel: controller.signal,
          beforeRun: async () => !controller.signal.aborted,
          run: async (_, signal, report) => {
            started = true;
            setUpgrading(true);
            const result = await execBrewWithProgress(
              ["upgrade", "--formula", target],
              (progress) => report(progress.message),
              signal,
              // brew cleans up after an upgrade, and would not know what this view holds back.
              { env: { HOMEBREW_NO_INSTALL_CLEANUP: "1" } },
            );
            // brew exits 0 when it declines, say because it was upgraded elsewhere meanwhile.
            const declined = upgradeSkipReason(`${result.stderr ?? ""}\n${result.stdout ?? ""}`, skip.name);
            if (declined) throw new Error(declined);
          },
        });
      } finally {
        runAbort.current = undefined;
        running.current = false;
        setUpgrading(false);
        // Even a failed or canceled upgrade can have changed what is installed.
        if (started) {
          markOutdatedSnapshotDirty();
          rescan(true);
        }
      }
    },
    [rescan],
  );

  /** Run a permission fix under the same lock. False if something else has it. */
  const exclusively = useCallback(async (task: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    try {
      await task();
    } finally {
      running.current = false;
    }
    return true;
  }, []);

  /** The same question, for a run that happens in the terminal instead. */
  const confirmAll = useCallback(
    async () => data !== undefined && confirmAlert(confirmation(planCleanup(data.items, data.blocked), data)),
    [data],
  );

  const setSkip = useCallback(
    async (name: string, skip: boolean) => {
      quietScan.current = true;
      try {
        await mutate(setCleanupSkip(name, skip), {
          optimisticUpdate: (current) => {
            if (!current) return current as unknown as ReviewData; // only offered on a loaded list
            if (!skip) return { ...current, skips: current.skips.filter((other) => other !== name) };
            return {
              ...current,
              items: current.items.filter(
                (item) => item.name !== name || (item.kind !== "keg" && item.kind !== "dependency"),
              ),
              blocked: current.blocked.filter((keg) => keg.name !== name),
              waiting: current.waiting.filter((item) => item.name !== name),
              skips: [...current.skips, name].sort(),
            };
          },
        });
      } catch (err) {
        await showBrewFailureToast("Couldn't Save Skipped Packages", ensureError(err));
      }
    },
    [mutate],
  );

  return {
    data,
    error: scan.error,
    isLoading: scan.isLoading || run !== undefined || upgrading || previewing,
    ready,
    upgrading,
    run,
    outcome,
    cleanUp,
    upgrade,
    exclusively,
    confirmAll,
    cancel: () => runAbort.current?.abort(),
    rescan,
    setSkip,
  };
}

function confirmation(plan: { items: CleanupItem[]; bytes: number }, data: CleanupScan, only?: string) {
  const { blocked, waiting } = data;
  const staying = blocked.length + waiting.length;
  const dependencies = plan.items.filter((item) => item.kind === "dependency").length;
  const downloads = plan.items.filter((item) => item.kind === "download").length;
  const message = [
    only && downloads > 0 && downloads < plan.items.length
      ? `This includes ${formatCount(downloads, "cached download")}.`
      : undefined,
    plan.bytes > 0 ? `Frees about ${formatBrewSize(plan.bytes)}.` : undefined,
    dependencies > 0
      ? `Uninstalls ${formatCount(dependencies, "formula", "formulae")} that nothing needs any more.`
      : undefined,
    only || blocked.length === 0
      ? undefined
      : staying === 1
        ? `${blocked[0].name} ${blocked[0].version} stays until you fix its permissions.`
        : `${staying} items stay until you fix permissions.`,
  ];
  // Named from brew's own dry run: after a rename, the name points to another formula.
  const names = [...new Set(plan.items.map((item) => item.name))].join(", ");
  return {
    title: !only
      ? `Clean up ${formatCount(plan.items.length, "item")}?`
      : downloads === plan.items.length
        ? `Clean up cached downloads of ${names}?`
        : `Clean up old versions of ${names}?`,
    message: message.filter(Boolean).join(" "),
    primaryAction: { title: "Clean Up", style: Alert.ActionStyle.Destructive },
  };
}
