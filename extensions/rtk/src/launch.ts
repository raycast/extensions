import { launchCommand, LaunchType, open } from "@raycast/api";
import manifest from "../package.json";

export async function showCommand(name: "token-savings" | "command-history") {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    // Raycast 2.16 can miss a locally installed widget's sibling commands.
    if (
      !(error instanceof Error) ||
      !error.message.includes("Command not found")
    )
      throw error;
    await open(
      "raycast://extensions/" +
        manifest.author +
        "/" +
        manifest.name +
        "/" +
        name,
    );
  }
}
