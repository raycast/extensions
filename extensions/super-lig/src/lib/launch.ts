import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export type CommandName = "standings" | "fixtures" | "clubs";

/**
 * Opens another command of the extension, optionally narrowed to a club. Raycast rejects the launch when the user has
 * disabled that command, so the failure is shown instead of being lost.
 */
export const openCommand = async (name: CommandName, clubId?: string) => {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context: clubId ? { clubId } : undefined });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open the command" });
  }
};
