import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const titles = {
  "next-trains": "Next Trains",
  "favorite-routes": "Favorite Routes",
} as const;

export async function openTrainCommand(name: keyof typeof titles) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: `Could Not Open ${titles[name]}`,
      message: "Check that the command is enabled in Raycast Settings and try again.",
    });
  }
}
