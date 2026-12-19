import { Icon, Toast, open, openExtensionPreferences, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { ExportFolderError } from "./api/export";
import {
  LibraryAccessError,
  LibraryBusyError,
  LibraryMissingError,
  LibrarySchemaError,
  OtherLibraryError,
} from "./api/library";
import { PhotosAutomationError, PhotosItemMissingError } from "./api/photos-app";

const FULL_DISK_ACCESS = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";
const AUTOMATION = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

/** What went wrong, said once for every surface: a title, what to do, an icon and the way out when there is one. */
export type Failure = {
  title: string;
  message: string;
  icon: Icon;
  action?: { title: string; onAction: () => void };
};

/** An error's own words. */
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The failures the user can do something about, each with its own title. */
function knownFailure(error: unknown): Failure | undefined {
  if (error instanceof LibraryAccessError) {
    return {
      title: "Raycast needs Full Disk Access",
      message:
        "macOS lets only apps with Full Disk Access read the Photos library, where the extension finds your items and their thumbnails.",
      icon: Icon.Lock,
      action: { title: "Open Privacy Settings", onAction: () => void open(FULL_DISK_ACCESS) },
    };
  }
  if (error instanceof PhotosAutomationError) {
    return {
      title: "Raycast may not control Photos",
      message: "Allow Raycast to control Photos in System Settings › Privacy & Security › Automation.",
      icon: Icon.Lock,
      action: { title: "Open Automation Settings", onAction: () => void open(AUTOMATION) },
    };
  }
  if (error instanceof OtherLibraryError) {
    return {
      title: "Photos is showing another library",
      message: `${error.message} Open the System Photo Library in Photos (hold ⌥ while opening Photos), or make this one the System Photo Library in Photos › Settings › General.`,
      icon: Icon.Folder,
    };
  }
  if (error instanceof LibraryBusyError) {
    return { title: "Your Photos library is busy", message: error.message, icon: Icon.Hourglass };
  }
  if (error instanceof PhotosItemMissingError) {
    return { title: "Photos doesn't have it", message: error.message, icon: Icon.QuestionMark };
  }
  if (error instanceof LibraryMissingError || error instanceof LibrarySchemaError) {
    return { title: "Can't read your Photos library", message: error.message, icon: Icon.ExclamationMark };
  }
  if (error instanceof ExportFolderError) {
    return {
      title: "The export folder isn't there",
      message: error.message,
      icon: Icon.Folder,
      action: { title: "Open Extension Preferences", onAction: () => void openExtensionPreferences() },
    };
  }
  return undefined;
}

/** A failure explained: a known one by its cause, anything else with `title` and its own message (or `message`). */
export function explainFailure(error: unknown, title: string, message?: string): Failure {
  return knownFailure(error) ?? { title, message: message ?? messageOf(error), icon: Icon.ExclamationMark };
}

/** What a failed command said, without the line Node puts first (`Command failed: <command>`), which names the user's paths. */
function commandOutput(message: string): string {
  const said = message
    .split("\n")
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean);
  return said.length > 0 ? said.join(" ") : "it didn't finish";
}

/**
 * A failure for Ray to relay: a known one's title and what to do about it, any other as `otherwise`
 * says it; a failed command by what it said, never its command line.
 */
export function toolError(error: unknown, otherwise?: (message: string) => string): Error {
  const known = knownFailure(error);
  if (known) return new Error(`${known.title}. ${known.message}`);
  const { code, syscall } = (error ?? {}) as NodeJS.ErrnoException;
  if (code && syscall) {
    // A file's failure (`EACCES: permission denied, mkdir '/Users/…'`) by its code alone: the path names the user.
    const said = `${code} on ${syscall}`;
    return new Error(
      otherwise
        ? otherwise(said)
        : `A file couldn't be read or written (${said}). Try again, and check the disk has room.`,
    );
  }
  const message = messageOf(error);
  if (!/^Command (failed|timed out|was killed)/.test(message))
    return new Error(otherwise ? otherwise(message) : message);
  const said = commandOutput(message);
  return new Error(
    otherwise ? otherwise(said) : `The Photos library couldn't be read or changed (${said}). Try again.`,
  );
}

/** A tool's work, its failures said the way Ray should relay them. */
export async function explained<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toolError(error);
  }
}

/** A failure in one line, for a HUD, which carries no action: a known one's title, else `title: message`. */
export const failureLine = (error: unknown, title: string) =>
  knownFailure(error)?.title ?? `${title}: ${messageOf(error)}`;

/** A failure toast, explained, with the way out when there is one. */
export function showActionFailure(error: unknown, title: string) {
  const failure = explainFailure(error, title);
  return showFailureToast(error, { title: failure.title, message: failure.message, primaryAction: failure.action });
}

/** How an action ended, for its toast; the work returns none to hide the toast. */
export type Outcome = Pick<Toast.Options, "style" | "title" | "message" | "primaryAction" | "secondaryAction">;

/** The actions running, by key, with their toast once it shows. */
const running = new Map<string, Toast | undefined>();

/**
 * One action's flow: an animated toast while `work` runs, then the outcome it returns (a success
 * unless it says otherwise), or the failure explained. A second start of the same `key` while one
 * runs does nothing but say so on the running one's toast.
 */
export async function runWithToast(
  { progress, failure, key }: { progress: string; failure: string; key?: string },
  work: (toast: Toast) => Promise<Outcome | void>,
) {
  if (key !== undefined) {
    if (running.has(key)) {
      // A message already there (Import's duplicate hint) says more than this one would.
      const toast = running.get(key);
      if (toast && !toast.message) toast.message = "Already running: wait for it to finish";
      return;
    }
    running.set(key, undefined);
  }
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: progress });
    if (key !== undefined) running.set(key, toast);
    try {
      const outcome = await work(toast);
      if (!outcome) return void (await toast.hide());
      const cleared = { message: undefined, primaryAction: undefined, secondaryAction: undefined };
      Object.assign(toast, { style: Toast.Style.Success, ...cleared, ...outcome });
    } catch (error) {
      await showActionFailure(error, failure);
    }
  } finally {
    if (key !== undefined) running.delete(key);
  }
}
