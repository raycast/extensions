import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { AuthError } from "./api";
import { clearSession } from "./session";

/** Shows an error without leaking request data. An expired login is cleared so the next action asks to log in. */
export async function showError(title: string, error: unknown): Promise<void> {
  if (error instanceof AuthError) await clearSession();
  await showFailureToast(error, { title });
}

/** Opens another command of this extension. It fails when the user has disabled that command, so say so. */
export async function openCommand(name: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open the command. Is it turned on in Raycast's settings?" });
  }
}
