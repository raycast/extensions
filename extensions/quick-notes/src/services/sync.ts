// Syncing with the Auto Save folder, from the Sync with Folder command and from Sync Now in
// View Notes: the sync itself, and what the user is told about it.
import {
  environment,
  LaunchType,
  openExtensionPreferences,
  showToast,
  Toast,
  updateCommandMetadata,
} from "@raycast/api";
import { format } from "date-fns";
import { describeReport, FolderUnavailableError, syncFolder } from "../storage/folder";
import type { FolderReport } from "../storage/folder";
import { autoSaveFolder, folderEnv } from "./config";
import { plural } from "./feedback";
import { syncNow } from "./store";

// Shown next to the command in Raycast's root search, so a sync that runs on its own
// every few minutes can say how it went without a toast
const showSubtitle = async (subtitle: string): Promise<void> => {
  try {
    await updateCommandMetadata({ subtitle });
  } catch {
    // Only a nicety
  }
};

interface SyncRun {
  /** Nothing is shown; how it went is left to the command's subtitle. */
  quiet: boolean;
  /** Whether how it went is put next to the running command in Raycast's root search. */
  subtitle: boolean;
  run: (folder: string) => Promise<FolderReport | undefined>;
}

const sync = async ({ quiet, subtitle, run }: SyncRun): Promise<void> => {
  const setSubtitle = subtitle ? showSubtitle : async () => undefined;
  const folder = autoSaveFolder();
  if (!folder) {
    await setSubtitle("No Auto Save Location set");
    if (!quiet) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Auto Save Location Set",
        message: "Set a folder in the extension preferences",
        primaryAction: {
          title: "Open Extension Preferences",
          onAction: () => openExtensionPreferences(),
        },
      });
    }
    return;
  }

  const toast = quiet ? undefined : await showToast({ style: Toast.Style.Animated, title: "Syncing Notes…" });
  try {
    const report = await run(folder);
    if (!report) {
      // The folder was taken out of the settings while this was starting
      toast?.hide();
      return;
    }
    const problems = report.problems.length;
    await setSubtitle(
      `Synced ${format(new Date(), "HH:mm")} · ${plural(report.noteCount, "note")}` +
        (problems > 0 ? ` · ${plural(problems, "problem")}` : ""),
    );
    if (!toast) {
      for (const problem of report.problems) {
        console.error(`Quick Notes sync: ${problem}`);
      }
    } else if (problems > 0) {
      toast.style = Toast.Style.Failure;
      toast.title = `Notes Synced, with ${plural(problems, "Problem")}`;
      toast.message = report.problems[0];
    } else {
      toast.style = Toast.Style.Success;
      toast.title = "Notes Synced";
      toast.message = describeReport(report) || "Everything is up to date";
    }
  } catch (error) {
    const folderMissing = error instanceof FolderUnavailableError;
    await setSubtitle(folderMissing ? "Auto Save folder not found" : "Sync failed");
    if (!toast) {
      console.error("Quick Notes sync failed:", error);
      return;
    }
    toast.style = Toast.Style.Failure;
    toast.title = folderMissing ? error.message : "Error Syncing Notes";
    toast.message = folderMissing || !(error instanceof Error) ? undefined : error.message;
  }
};

/** The Sync with Folder command. A run that Raycast started on its own stays quiet. */
export const runSync = (): Promise<void> =>
  sync({
    quiet: environment.launchType === LaunchType.Background,
    subtitle: true,
    run: (folder) => syncFolder(folderEnv(folder)),
  });

/**
 * Sync Now in View Notes: the same sync, run by the list itself, so it works whether or not
 * the Sync with Folder command is enabled and the list shows what came in.
 */
export const syncFromList = (): Promise<void> => sync({ quiet: false, subtitle: false, run: () => syncNow() });
