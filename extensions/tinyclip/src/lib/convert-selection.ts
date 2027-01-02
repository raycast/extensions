import { open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { explainEmpty } from "./describe.ts";
import { automationSettingsURL, FinderAccessError, readSelection } from "./selection.ts";
import { convert, downloadURL, findTinyClip, notInstalled } from "./tinyclip.ts";
import { commonServices } from "./targets.ts";

/** The whole of a direct command: from the Finder selection to converting, without a view. */
export async function convertSelection(id: keyof typeof commonServices): Promise<void> {
  try {
    const [tinyclip, selection] = await Promise.all([findTinyClip(), readSelection()]);
    if (!tinyclip) {
      await showToast({
        style: Toast.Style.Failure,
        ...notInstalled,
        primaryAction: { title: "Download TinyClip", onAction: () => open(downloadURL) },
      });
      return;
    }

    const problem = explainEmpty(selection);
    if (problem) {
      await showToast({ style: Toast.Style.Failure, ...problem });
      return;
    }

    await convert(tinyclip, selection, commonServices[id]);
  } catch (error) {
    if (error instanceof FinderAccessError) {
      await showFailureToast(error, {
        title: error.title,
        primaryAction: { title: "Open Automation Settings", onAction: () => open(automationSettingsURL) },
      });
      return;
    }
    await showFailureToast(error, { title: "Couldn't send the video to TinyClip" });
  }
}
