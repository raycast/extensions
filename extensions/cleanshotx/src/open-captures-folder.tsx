import { closeMainWindow, open } from "@raycast/api";
import { getCaptures, getSaveDirectory } from "./history";
import { showError, showFailure } from "./utils";

export default async function Command() {
  try {
    const captures = await getCaptures();

    if (captures.length === 0) {
      return await showFailure("No captures found", "Take a capture with CleanShot X first");
    }

    const directory = await getSaveDirectory(captures);

    if (!directory) {
      return await showFailure(
        "Save folder not found",
        "None of the recent captures were saved to a folder on this Mac",
      );
    }

    await open(directory);
    await closeMainWindow();
  } catch (error) {
    await showError("Could not open captures folder", error);
  }
}
