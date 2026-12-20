import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function launch(name: string, talkId?: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context: talkId ? { talkId } : undefined });
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not open Inalia command. Check that it’s enabled in Raycast.",
    });
  }
}
