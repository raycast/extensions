import type { BridgeFailure, FolderFailure } from "./bridge.ts";

export type FailureCopy = {
  title: string;
  description: string;
  /** Whether to show the Open Voyager action */
  offersOpenVoyager: boolean;
  offersOpenSettings?: boolean;
  offersRetry?: boolean;
};

/** Empty-view copy and recovery actions for Voyager failures. */
export function failureCopy(failure: BridgeFailure | FolderFailure): FailureCopy {
  switch (failure.kind) {
    case "setup_required":
      return {
        title: "Finish Setting Up Voyager",
        description: "Finish setup in Voyager, then try again.",
        offersOpenVoyager: true,
      };
    case "update_app":
      return {
        title: "Update Voyager",
        description: "This command needs a newer Voyager. Update Voyager, then try again.",
        offersOpenVoyager: true,
      };
    case "update_extension":
      return {
        title: "Update the Extension",
        description: "Update the Voyager extension in Raycast, then try again.",
        offersOpenVoyager: false,
      };
    case "location_permission_denied":
      return {
        title: "Voyager Doesn’t Have Access to This Folder",
        description: "Check the folder’s permissions, then try again.",
        offersOpenVoyager: false,
        offersRetry: true,
      };
    case "location_offline":
      return {
        title: "This Location Is Offline",
        description: "Check your connection, then try again.",
        offersOpenVoyager: false,
        offersRetry: true,
      };
    case "drive_disconnected":
      return {
        title: "This Drive Is Disconnected",
        description: "Reconnect the drive, then try again.",
        offersOpenVoyager: false,
        offersRetry: true,
      };
    case "full_disk_access_required":
      return {
        title: "Voyager Needs Full Disk Access",
        description: "Allow Full Disk Access for Voyager in System Settings, then try again.",
        offersOpenVoyager: false,
        offersOpenSettings: true,
        offersRetry: true,
      };
    case "folder_missing":
      return {
        title: "This Folder Couldn’t Be Found",
        description: "It may have been moved or deleted.",
        offersOpenVoyager: false,
      };
    case "folder_timed_out":
      return {
        title: "Voyager Took Too Long to Load This Folder",
        description: "Try again in a moment.",
        offersOpenVoyager: false,
        offersRetry: true,
      };
    case "location_unavailable":
    case "folder_load_failed":
      return {
        title: "Couldn’t Load This Folder",
        description: "Try again in a moment.",
        offersOpenVoyager: false,
        offersRetry: true,
      };
    case "stale_target":
      return {
        title: "Choose the Pinned Tab Again",
        description: "The pinned tabs have refreshed. Select the tab again.",
        offersOpenVoyager: false,
      };
    case "timed_out":
      return {
        title: "Voyager Took Too Long",
        description: "Try again in a moment.",
        offersOpenVoyager: false,
        offersRetry: true,
      };
    case "unreachable":
      return {
        title: "Couldn't Connect to Voyager",
        description: "Open Voyager, then try again.",
        offersOpenVoyager: true,
      };
    case "failed":
      return {
        title: "Couldn’t Load This List",
        description: failure.retryable ? "Try again in a moment." : "Go back and reopen the command.",
        offersOpenVoyager: false,
        offersRetry: failure.retryable,
      };
  }
}
