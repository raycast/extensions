import { closeMainWindow, open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getCaptures, getSaveDirectory } from "./history";

export default async function Command() {
  try {
    const captures = await getCaptures();

    if (captures.length === 0) {
      return await showToast({
        style: Toast.Style.Failure,
        title: "No captures found",
        message: "Take a capture with CleanShot X first",
      });
    }

    const directory = await getSaveDirectory(captures);

    if (!directory) {
      return await showToast({
        style: Toast.Style.Failure,
        title: "Save folder not found",
        message: "None of the recent captures were saved to a folder on this Mac",
      });
    }

    await open(directory);
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Could not open captures folder" });
  }
}
