import { Toast, closeMainWindow, open, popToRoot, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  TabNoLongerOpenError,
  closeOpenTab,
  focusOpenTab,
  isAccessibilityPermissionError,
  isAutomationPermissionError,
} from "./browser";
import { PRIVACY_ACCESSIBILITY_URL, PRIVACY_AUTOMATION_URL } from "./constants";
import { SearchTab } from "./types";

const BACKGROUND_REFRESH_DELAY_MS = 120;

interface CloseTabOptions {
  hasPinnedTabs?: boolean;
  isLoading?: boolean;
  onRefresh?: () => void;
  onOptimisticRemove?: (tabId: string) => void;
  onCloseConfirmed?: (tabId: string) => void;
  onRollback?: (tabId: string) => void;
}

interface QueuedClose {
  tab: SearchTab;
  options: CloseTabOptions;
  resolve: (closed: boolean) => void;
}

const closeQueue: QueuedClose[] = [];
const queuedTabIds = new Set<string>();
let drainingQueue = false;
let pendingRefreshTimer: ReturnType<typeof setTimeout> | null = null;

// Persist duplicate-URL accounting across consecutive batches that share the same tab snapshot
// (e.g., when a second close starts before the delayed refresh from the previous batch finishes).
let trackedSnapshotAt = -1;
const closedOccurrencesByUrl = new Map<string, number[]>();
let closedInCurrentSnapshot = 0;

function syncSnapshotAccounting(snapshotAt: number) {
  if (snapshotAt > trackedSnapshotAt) {
    trackedSnapshotAt = snapshotAt;
    closedOccurrencesByUrl.clear();
    closedInCurrentSnapshot = 0;
  }
}

function scheduleBackgroundRefresh(onRefresh: () => void) {
  if (pendingRefreshTimer !== null) {
    clearTimeout(pendingRefreshTimer);
  }
  pendingRefreshTimer = setTimeout(() => {
    pendingRefreshTimer = null;
    onRefresh();
  }, BACKGROUND_REFRESH_DELAY_MS);
}

/**
 * Switch directly to a live open tab in Search Browser with consistent error & permission handling.
 */
export async function switchToOpenTab(
  tab: SearchTab,
  options: { hasPinnedTabs?: boolean; skipFastKeyCode?: boolean } = {}
): Promise<void> {
  try {
    await closeMainWindow();
    await focusOpenTab(tab, options);
    await popToRoot();
  } catch (error) {
    if (isAccessibilityPermissionError(error)) {
      await showHUD("Grant Raycast Accessibility permission to switch background tabs");
      await open(PRIVACY_ACCESSIBILITY_URL);
      return;
    }
    await showFailureToast(error, { title: "Failed to switch to tab" });
  }
}

async function safeUpdateToast(
  toastPromise: Promise<Toast> | null,
  update: { style: Toast.Style; title: string; message?: string }
): Promise<void> {
  if (!toastPromise) return;
  try {
    const toast = await toastPromise;
    toast.style = update.style;
    toast.title = update.title;
    toast.message = update.message;
  } catch {
    // Ignore toast UI errors so they never undo a completed browser action.
  }
}

async function showPermissionFailureToast(error: unknown): Promise<void> {
  if (isAccessibilityPermissionError(error)) {
    await showFailureToast(error, {
      title: "Accessibility permission required",
      primaryAction: { title: "Open Accessibility Settings", onAction: () => open(PRIVACY_ACCESSIBILITY_URL) },
    });
    return;
  }
  await showFailureToast(error, {
    title: "Automation permission required",
    primaryAction: { title: "Open Automation Settings", onAction: () => open(PRIVACY_AUTOMATION_URL) },
  });
}

async function drainCloseQueue() {
  if (drainingQueue) return;
  drainingQueue = true;

  let closedCount = 0;
  let failedCount = 0;
  let lastClosedTitle = "";
  let hadFailure = false;
  let abortedForPermission = false;
  let lastRefresh: (() => void) | undefined;
  let sharedToastPromise: Promise<Toast> | null = null;

  try {
    while (closeQueue.length > 0) {
      const next = closeQueue.shift()!;
      const { tab, options } = next;
      const remainingTotal = closeQueue.length + 1;
      let closed = false;

      try {
        if (!hadFailure) {
          const progressTitle = remainingTotal > 1 ? `Closing ${remainingTotal} tabs…` : "Closing tab…";
          if (!sharedToastPromise) {
            sharedToastPromise = showToast({
              style: Toast.Style.Animated,
              title: progressTitle,
              message: tab.title,
            });
          } else {
            void safeUpdateToast(sharedToastPromise, {
              style: Toast.Style.Animated,
              title: progressTitle,
              message: tab.title,
            });
          }
        }

        const snapshotAt = tab.snapshotFetchedAt ?? 0;
        syncSnapshotAccounting(snapshotAt);

        // Adjust expected occurrence/count for any earlier duplicate-URL closes from this same snapshot
        const urlKey = `${tab.windowId}\0${tab.url}`;
        const priorClosedOccs = closedOccurrencesByUrl.get(urlKey) ?? [];
        const rawOcc = Math.max(1, tab.urlOccurrence ?? 1);
        const rawUrlCount = Math.max(rawOcc, tab.windowUrlCount ?? 1);
        const closedBeforeThis = priorClosedOccs.filter((occ) => occ < rawOcc).length;
        const expectedOccurrence = Math.max(1, rawOcc - closedBeforeThis);
        const expectedUrlCount = Math.max(1, rawUrlCount - priorClosedOccs.length);

        try {
          await closeOpenTab(tab, {
            hasPinnedTabs: options.hasPinnedTabs,
            skipFastKeyCode: options.isLoading || closedInCurrentSnapshot > 0,
            expectedOccurrence,
            expectedUrlCount,
          });
          closed = true;
          closedCount += 1;
          closedInCurrentSnapshot += 1;
          lastClosedTitle = tab.title;
          priorClosedOccs.push(rawOcc);
          closedOccurrencesByUrl.set(urlKey, priorClosedOccs);
          options.onCloseConfirmed?.(tab.id);
        } catch (error) {
          hadFailure = true;
          failedCount += 1;

          if (error instanceof TabNoLongerOpenError) {
            options.onCloseConfirmed?.(tab.id);
            const title = error.message.startsWith("Search Browser is not running")
              ? "Search Browser is not running"
              : "Tab is no longer open";
            try {
              await showFailureToast(error, { title });
            } catch {
              // Ignore toast failure
            }
          } else if (isAccessibilityPermissionError(error) || isAutomationPermissionError(error)) {
            options.onRollback?.(tab.id);
            abortedForPermission = true;

            // Roll back and drain all remaining queued items so the permission toast isn't overwritten
            while (closeQueue.length > 0) {
              const skipped = closeQueue.shift()!;
              queuedTabIds.delete(skipped.tab.id);
              skipped.options.onRollback?.(skipped.tab.id);
              skipped.resolve(false);
            }

            try {
              await showPermissionFailureToast(error);
            } catch {
              // Ignore toast failure
            }
          } else {
            // Tab was NOT confirmed closed — put it back into the list immediately.
            options.onRollback?.(tab.id);
            try {
              await showFailureToast(error, { title: "Failed to close tab" });
            } catch {
              // Ignore toast failure
            }
          }
        }
      } finally {
        queuedTabIds.delete(tab.id);
        if (options.onRefresh) {
          lastRefresh = options.onRefresh;
        }
        next.resolve(closed);
      }
    }

    // Show final summary toast unless we already displayed a failure/permission toast or more work arrived
    if (!abortedForPermission && closeQueue.length === 0) {
      if (closedCount > 0 && failedCount === 0) {
        await safeUpdateToast(sharedToastPromise, {
          style: Toast.Style.Success,
          title: closedCount === 1 ? `Closed "${lastClosedTitle}"` : `Closed ${closedCount} tabs`,
          message: undefined,
        });
      } else if (closedCount > 0 && failedCount > 0) {
        try {
          await showToast({
            style: Toast.Style.Failure,
            title: `Closed ${closedCount} ${closedCount === 1 ? "tab" : "tabs"} · ${failedCount} failed`,
          });
        } catch {
          // Ignore toast failure
        }
      }
    }
  } finally {
    drainingQueue = false;
    // If another close was queued while awaiting the summary toast, restart draining immediately
    if (closeQueue.length > 0) {
      void drainCloseQueue();
    } else if (lastRefresh && !abortedForPermission) {
      scheduleBackgroundRefresh(lastRefresh);
    }
  }
}

/**
 * Shared UI handler for closing live Search Browser tabs with instant optimistic UI removal,
 * silent background AppleScript close (no focus switch when targeting Search's main window),
 * serialized FIFO queue for rapid consecutive closes, coalesced background refresh, and rollback on failure.
 */
export function closeTabWithFeedback(tab: SearchTab, options: CloseTabOptions = {}): Promise<boolean> {
  if (tab.source !== "live" || queuedTabIds.has(tab.id)) {
    return Promise.resolve(false);
  }

  // Cancel any pending refresh while a new close is being queued so earlier refreshes don't race.
  if (pendingRefreshTimer !== null) {
    clearTimeout(pendingRefreshTimer);
    pendingRefreshTimer = null;
  }

  // Immediately hide the tab from Raycast's list so rapid Return presses feel instantaneous.
  queuedTabIds.add(tab.id);
  options.onOptimisticRemove?.(tab.id);

  return new Promise<boolean>((resolve) => {
    closeQueue.push({ tab, options, resolve });
    void drainCloseQueue();
  });
}
