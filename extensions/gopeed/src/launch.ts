import { launchCommand, LaunchType, open } from "@raycast/api";
import manifest from "../package.json";

export async function showCommand(
  name: "downloads" | "add-download",
  taskId?: string,
) {
  const context = taskId ? { taskId } : undefined;
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    // Raycast 2.16 can miss a locally installed widget's sibling commands.
    if (
      !(error instanceof Error) ||
      !error.message.includes("Command not found")
    )
      throw error;
    const query = context
      ? "?context=" + encodeURIComponent(JSON.stringify(context))
      : "";
    await open(
      "raycast://extensions/" +
        manifest.author +
        "/" +
        manifest.name +
        "/" +
        name +
        query,
    );
  }
}
