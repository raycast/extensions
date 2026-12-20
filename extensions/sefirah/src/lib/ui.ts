import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { launchSefirah, SefirahNotInstalledError } from "./sefirah";

/** Opens Sefirah; shows a failure toast instead of throwing (e.g. when it isn't installed). */
export async function openSefirah() {
  try {
    await launchSefirah();
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Sefirah" });
  }
}

/** Action handler that opens another command of this extension; fails with a toast (e.g. command disabled). */
export function openCommand(name: string, context?: Record<string, string>) {
  return async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, context });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't open command" });
    }
  };
}

/** Empty-state text for a failed refresh, with the real error message. */
export function errorState(error: Error) {
  return error instanceof SefirahNotInstalledError
    ? { title: "Sefirah not found", subtitle: "Install Sefirah and pair your phone" }
    : { title: "Couldn't read Sefirah", subtitle: error.message };
}
