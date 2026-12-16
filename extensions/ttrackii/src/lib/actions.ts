import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function refreshMenuBar() {
  // The menu bar reads the snapshot the mutation just saved, so this costs no request.
  // It throws when the menu-bar command isn't enabled; a refresh must never turn a
  // successful timer mutation into an apparent failure.
  await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(
    () => undefined,
  );
}
export function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Try refreshing.";
}
export async function launch(name: string, context?: Record<string, unknown>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open ttrackii command" });
  }
}
