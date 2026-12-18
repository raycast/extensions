// Opening another command of this extension, from a list, a widget or the Dashboard.
import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const TITLE: Record<string, string> = {
  dashboard: "Dashboard",
  machines: "Machines",
  processes: "Processes",
  "check-problems": "Check for Problems",
};

/** Says so when the command cannot open, such as when the user turned it off in Raycast's settings. */
export async function openCommand(name: string, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${TITLE[name] ?? name}` });
  }
}
