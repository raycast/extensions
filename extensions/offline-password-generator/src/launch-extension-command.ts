import { launchCommand, LaunchType } from "@raycast/api";
import { showSafeFailure } from "./show-safe-failure";

export async function launchExtensionCommand(options: {
  name: string;
  context: Record<string, unknown>;
}): Promise<void> {
  try {
    await launchCommand({
      name: options.name,
      type: LaunchType.UserInitiated,
      context: options.context,
    });
  } catch {
    await showSafeFailure("Could not open the command.");
  }
}
