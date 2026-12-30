import { showToast, Toast, clearSearchBar, environment, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { createTimeEntry, stopTimeEntry, TimeEntry } from "@/api";
import type { TimeEntryMetaData } from "@/api/timeEntries";
import { refreshMenuBar } from "@/helpers/common";

export function useTimeEntryActions(revalidateRunningTimeEntry: () => void, revalidateTimeEntries: () => void) {
  const menuBar = environment.commandName === "menuBar";

  async function runTimerAction(action: () => Promise<unknown>, progress: string, success: string, failure: string) {
    if (!menuBar) await showToast(Toast.Style.Animated, progress);
    try {
      await action();
    } catch (error) {
      if (menuBar) await showHUD(failure);
      else await showFailureToast(error, { title: failure });
      return false;
    }

    revalidateRunningTimeEntry();
    revalidateTimeEntries();
    refreshMenuBar();
    if (menuBar) await showHUD(success);
    else await showToast(Toast.Style.Success, success);
    return true;
  }

  async function resumeTimeEntry(timeEntry: TimeEntry & TimeEntryMetaData, options?: { keepSearch?: boolean }) {
    const resumed = await runTimerAction(
      () =>
        createTimeEntry({
          projectId: timeEntry.project_id ?? undefined,
          projectDetails: timeEntry,
          workspaceId: timeEntry.workspace_id,
          description: timeEntry.description,
          tags: timeEntry.tags,
          billable: timeEntry.billable,
        }),
      "Starting timer...",
      "Time entry resumed",
      "Failed to resume time entry",
    );
    if (resumed && !menuBar && !options?.keepSearch) {
      await clearSearchBar({ forceScrollToTop: true }).catch(() => {
        // Clearing search is optional once the timer has started.
      });
    }
  }

  async function stopRunningTimeEntry(entry: TimeEntry) {
    await runTimerAction(
      () => stopTimeEntry({ id: entry.id, workspaceId: entry.workspace_id }),
      "Stopping time entry...",
      "Stopped time entry",
      "Failed to stop time entry",
    );
  }

  return { resumeTimeEntry, stopRunningTimeEntry };
}
