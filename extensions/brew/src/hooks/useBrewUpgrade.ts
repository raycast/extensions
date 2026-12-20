/**
 * Hook for upgrading all outdated packages.
 *
 * Progress is reported via the toast/HUD. The per-package status is exposed so
 * that a list can show it, e.g. as the icon of each item.
 */

import { useCallback, useRef, useState } from "react";
import { showToast, Toast } from "@raycast/api";
import {
  actionsLogger,
  brewUpgradeOutdated,
  copyLogsAction,
  ensureError,
  formatCount,
  changingHomebrew,
  markOutdatedSnapshotDirty,
  preferences,
  showActionToast,
  showBrewFailureToast,
  upgradeKey,
  type ActionToastHandle,
  type OutdatedResults,
  type UpgradePackage,
  type UpgradePackageStatus,
} from "../utils";

/** Upgrade status of a package. */
export interface PackageState {
  status: UpgradePackageStatus;
  message?: string;
}

export interface BrewUpgrade {
  /** Upgrade status of each package, keyed by `upgradeKey` */
  states: Map<string, PackageState>;
  /** Outdated packages, as fetched when the upgrade started */
  outdated?: OutdatedResults;
  isUpgrading: boolean;
  /**
   * Upgrade the outdated packages, restricted to `selection` when given.
   * Does nothing if an upgrade is already running.
   */
  upgradeAll: (selection?: UpgradePackage[]) => Promise<void>;
  /** Set the status of a single package, e.g. when upgraded individually */
  setPackageState: (pkg: UpgradePackage, state: PackageState) => void;
  /** Cancel the running upgrade */
  cancel: () => void;
  /** Clear the upgrade status of all packages */
  reset: () => void;
}

export function useBrewUpgrade(): BrewUpgrade {
  const [states, setStates] = useState<Map<string, PackageState>>(new Map());
  const [outdated, setOutdated] = useState<OutdatedResults | undefined>();
  const [isUpgrading, setIsUpgrading] = useState(false);
  const toastRef = useRef<ActionToastHandle | undefined>(undefined);
  const isUpgradingRef = useRef(false);

  const setState = useCallback((key: string, state: PackageState) => {
    setStates((previous) => {
      const existing = previous.get(key);
      if (existing?.status === state.status && existing?.message === state.message) {
        return previous;
      }
      const next = new Map(previous);
      next.set(key, state);
      return next;
    });
  }, []);

  const setPackageState = useCallback(
    (pkg: UpgradePackage, state: PackageState) => setState(upgradeKey(pkg), state),
    [setState],
  );

  const upgradeAll = useCallback(
    async (selection?: UpgradePackage[]) => {
      // Homebrew does not support concurrent upgrades
      if (isUpgradingRef.current) {
        actionsLogger.log("Upgrade already running, skipping duplicate call");
        return;
      }
      isUpgradingRef.current = true;
      setIsUpgrading(true);

      actionsLogger.log("Starting upgrade process");

      const toast = showActionToast({ title: "Upgrading", message: "Updating Homebrew…", cancelable: true });
      toastRef.current = toast;

      // Progress is reported via the toast: only the package status is reflected in the list
      let total = 0;
      let finished = 0;
      let inRun = new Set<string>();

      try {
        const summary = await changingHomebrew(() =>
          brewUpgradeOutdated({
            greedy: preferences.greedyUpgrades,
            cancel: toast.abort?.signal,
            selection,
            onEvent: (event) => {
              switch (event.type) {
                case "update":
                  toast.updateTitle("Upgrading");
                  toast.updateMessage("Updating Homebrew…");
                  break;
                case "check":
                  toast.updateMessage("Checking for upgrades…");
                  break;
                case "start":
                  total = event.packages.length;
                  // The counter denominator. Pinned packages are reported as
                  // skipped but were filtered out before the run, so they are not
                  // in here — count only what the run actually attempts.
                  inRun = new Set(event.packages.map(upgradeKey));
                  setOutdated(event.outdated);
                  break;
                case "prefetch":
                  toast.updateTitle(`Downloading ${formatCount(total, "package")}`);
                  toast.updateMessage(event.progress?.message ?? "");
                  break;
                case "package":
                  if (event.status === "upgrading" && event.progress) {
                    // Download/install progress is shown in the toast only, to avoid
                    // re-rendering the list for every line of brew output
                    toast.updateMessage(event.progress.message);
                  } else {
                    if (event.status === "upgrading") {
                      toast.updateTitle(`Upgrading ${event.package.name} (${finished + 1}/${total})`);
                      toast.updateMessage("");
                    } else if (inRun.has(upgradeKey(event.package))) {
                      // Terminal status for a package this run attempted. A runtime
                      // decline counts; a pinned skip does not, because it was never
                      // in the denominator.
                      finished += 1;
                    }
                    setState(upgradeKey(event.package), { status: event.status, message: event.message });
                  }
                  break;
              }
            },
          }),
        );

        if (summary.canceled) {
          toast.hide();
          await showToast({
            style: Toast.Style.Failure,
            title: "Upgrade Canceled",
            message: `${formatCount(summary.upgraded.length, "package")} upgraded`,
          });
        } else if (summary.failed.length > 0) {
          // Keep the window open so the failed packages remain visible
          toast.hide();
          const failedNames = summary.failed.map((pkg) => pkg.name).join(", ");
          await showToast({
            style: Toast.Style.Failure,
            title: `Failed to upgrade ${formatCount(summary.failed.length, "package")}`,
            message: failedNames,
            primaryAction: copyLogsAction(
              `Failed to upgrade ${formatCount(summary.failed.length, "package")}\n\n${failedNames}`,
              { hideToast: true },
            ),
          });
        } else if (summary.upgraded.length === 0) {
          await toast.showSuccessHUD("Nothing to upgrade");
        } else {
          await toast.showSuccessHUD(`Upgraded ${formatCount(summary.upgraded.length, "package")}`);
        }
      } catch (err) {
        const error = ensureError(err);
        toast.hide();

        if (error.name === "AbortError") {
          actionsLogger.log("Upgrade canceled by user");
          await showToast({ style: Toast.Style.Failure, title: "Upgrade Canceled" });
        } else {
          actionsLogger.error("Upgrade failed", { name: error.name, message: error.message });
          await showBrewFailureToast("Upgrade failed", error);
        }
      } finally {
        // Whatever happened, the run changed what is outdated — its own
        // `brew update` alone can, even on cancellation or failure. Mark the
        // cached snapshot stale so the next launch waits for fresh data
        // instead of flashing the pre-run list.
        markOutdatedSnapshotDirty();
        isUpgradingRef.current = false;
        setIsUpgrading(false);
      }
    },
    [setState],
  );

  const cancel = useCallback(() => {
    toastRef.current?.abort?.abort();
  }, []);

  const reset = useCallback(() => {
    setStates(new Map());
    setOutdated(undefined);
  }, []);

  return { states, outdated, isUpgrading, upgradeAll, setPackageState, cancel, reset };
}
