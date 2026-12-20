import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { launchSefirah, SefirahNotInstalledError } from "./sefirah";

/** Action handler: start or focus Sefirah, with a toast if it can't. */
export async function openSefirah() {
  try {
    await launchSefirah();
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open Sefirah" });
  }
}

/** Action handler: open another command of this extension, with a toast if it's disabled. */
export function openCommand(name: string, context?: Record<string, string>) {
  return async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, context });
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't open command" });
    }
  };
}

/** Title and subtitle for a widget card whose refresh failed. */
export function errorState(error: Error): { title: string; subtitle: string } {
  if (error instanceof SefirahNotInstalledError) {
    return { title: "Sefirah not found", subtitle: "Install Sefirah and pair your phone" };
  }
  return { title: "Couldn't read Sefirah", subtitle: error.message };
}
