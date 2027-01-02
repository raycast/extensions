import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";

/** The extension's commands, as named in package.json. */
export const COMMAND = {
  CreatePost: { name: "create-post", title: "Create Post" },
  ScheduledPosts: { name: "scheduled-posts", title: "Scheduled Posts" },
} as const;
export type Command = (typeof COMMAND)[keyof typeof COMMAND];

/**
 * Opens another command of this extension. launchCommand throws when the
 * command is disabled in Raycast's settings, so the failure is shown as a toast.
 */
export async function openCommand(command: Command): Promise<void> {
  try {
    await launchCommand({ name: command.name, type: LaunchType.UserInitiated });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: `Couldn't open ${command.title}`,
      message: `Check that ${command.title} is enabled in Raycast's extension settings.`,
    });
  }
}
