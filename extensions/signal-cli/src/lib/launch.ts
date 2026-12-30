import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const TITLES: Record<string, string> = {
  setup: "Set up Signal",
  settings: "Manage Account",
  conversations: "Conversations",
  "send-message": "Send Message",
  "show-unread": "Show Unread Messages",
  "unread-menu-bar": "Unread Messages in Menu Bar",
};

/** Opens another command of this extension, and explains what to do when it is disabled. */
export async function openCommand(name: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: `Could not open ${TITLES[name] ?? name}`,
      message: "Check that the command is enabled in Raycast Settings → Extensions → Signal CLI.",
    });
  }
}

/** `openCommand` as an action handler. */
export const launch = (name: string) => () => openCommand(name);

/** Updates the menu bar's unread count now. Does nothing when that command is disabled. */
export function refreshMenuBar(): void {
  launchCommand({ name: "unread-menu-bar", type: LaunchType.Background }).catch(() => undefined);
}

/** Tells the user that read receipts are still waiting to be sent; the next sync retries them. */
export async function reportReceiptErrors(errors: string[]): Promise<void> {
  if (errors.length === 0) return;
  await showFailureToast(new Error(errors.join("\n")), {
    title: "Read receipts not sent yet",
    message: `Marked read here. The receipts are retried with the next sync.\n${errors.join("\n")}`,
  });
}
