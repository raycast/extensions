import * as fs from "node:fs";
import {
  Clipboard,
  Toast,
  getPreferenceValues,
  getSelectedFinderItems,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { formatUploadedLinks, uploadFilesWithUPic } from "./upic";

export default async function Command() {
  const prefs = getPreferenceValues<Preferences>();

  let selectedPaths: string[];
  try {
    const items = await getSelectedFinderItems();
    selectedPaths = items
      .map((item) => item.path)
      .filter((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  } catch (err) {
    await showFailureToast(err, {
      title: "No Finder selection",
      message: "Select one or more files in Finder first.",
    });
    return;
  }

  if (selectedPaths.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No uploadable files selected",
      message:
        "Folders cannot be uploaded directly. Select one or more files in Finder.",
    });
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title:
      selectedPaths.length === 1
        ? "Uploading 1 file with uPic…"
        : `Uploading ${selectedPaths.length} files with uPic…`,
  });

  try {
    const urls = await uploadFilesWithUPic(selectedPaths, {
      scriptPath: prefs.scriptPath,
      destinationName: prefs.destinationName,
      shortcutName: prefs.shortcutName,
    });
    const output = formatUploadedLinks(
      selectedPaths,
      urls,
      prefs.copyFormat ?? "url",
    );
    await Clipboard.copy(output);
    await toast.hide();
    await showHUD(
      urls.length === 1
        ? "Uploaded 1 file — link copied"
        : `Uploaded ${urls.length} files — links copied`,
    );
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "uPic upload failed";
    toast.message = err instanceof Error ? err.message : String(err);
  }
}
