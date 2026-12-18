import { LaunchType, environment, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

// The Toast API throws when a command runs in the background: menu bar
// commands always do, and so does any command launched by its interval.
// There, fall back to a HUD, which works in every mode.
export function canShowToast(): boolean {
  return environment.entryPointMode !== "menu-bar" && environment.launchType !== LaunchType.Background;
}

export async function showFailure(error: unknown, options: { title: string; message?: string }) {
  if (canShowToast()) {
    await showFailureToast(error, options);
    return;
  }
  await showHUD(options.message ? `${options.title}: ${options.message}` : options.title);
}
