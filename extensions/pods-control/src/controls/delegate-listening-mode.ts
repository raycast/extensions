import { launchCommand, LaunchType } from "@raycast/api";
import { CYCLE_LISTENING_MODE_COMMAND_NAME } from "../commands/names";
import { runWithCliGuard } from "../setup/guard";
import { runSetListeningModeCommand } from "./listening-mode";
import type { SetListeningModeLaunchContext } from "../commands/launch-context";
import type { ListeningModes } from "../features/types";

export async function setListeningMode(mode: ListeningModes): Promise<void> {
  // Delegate so Cycle Listening Mode can publish its own subtitle.
  const context: SetListeningModeLaunchContext = { operation: "set", mode };

  // A launch timeout could leave two commands offering CLI setup.
  await runWithCliGuard(async () => {
    try {
      await launchCommand({
        name: CYCLE_LISTENING_MODE_COMMAND_NAME,
        type: LaunchType.UserInitiated,
        context,
      });
    } catch (error) {
      console.warn("Could not delegate to Cycle Listening Mode; using the CLI fallback", error);
      // Leave publication to the status refresh to avoid changing the set command's subtitle.
      await runSetListeningModeCommand(mode, { updateCycleSubtitle: false });
    }
  });
}
