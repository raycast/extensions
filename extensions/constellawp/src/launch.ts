// Open one command from another. launchCommand throws when the person has
// disabled the target command: say so in a toast rather than doing nothing.

import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** The commands other commands open, with the title Raycast shows for each. */
const COMMAND_TITLES = {
  "search-sites": "Search Sites",
  "pending-updates": "View Pending Updates",
  activity: "View Activity",
  vulnerabilities: "View Vulnerabilities",
  "manage-accounts": "Manage Accounts",
} as const;

export type CommandName = keyof typeof COMMAND_TITLES;

/** Open a command of this extension, with an optional filter passed as launch context. */
export async function openCommand(name: CommandName, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: `Couldn't Open ${COMMAND_TITLES[name]}` });
  }
}
