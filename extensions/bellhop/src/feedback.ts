import { open, Toast } from "@raycast/api";
import type { Summary } from "./lib/engine.ts";

/**
 * Deep link used only from a user-invoked privacy action. Bellhop cannot grant itself
 * access.
 */
export const FULL_DISK_ACCESS_URL =
  "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";

/** Open the relevant Settings pane without modifying any privacy setting. */
export function openFullDiskAccessSettings(): Promise<void> {
  return open(FULL_DISK_ACCESS_URL);
}

/**
 * Identify completed store operations. Callers must also inspect the optional warning
 * before suppressing feedback.
 */
export function succeeded(summary: Summary): boolean {
  return summary.outcome === "cleared" || summary.outcome === "empty";
}

/** Toast for a summary, with a way to fix the problem when there is one. */
export function toastOptions(summary: Summary): Toast.Options {
  return {
    // A success that carries a message is a warning worth reading.
    style:
      succeeded(summary) && !summary.message
        ? Toast.Style.Success
        : Toast.Style.Failure,
    title: summary.title,
    message: summary.message,
    primaryAction:
      summary.outcome === "permission"
        ? {
            title: "Open Privacy Settings",
            onAction: () => void openFullDiskAccessSettings(),
          }
        : undefined,
  };
}
