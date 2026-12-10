import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getComprestoApp, showNotInstalledToast } from "./utils/checkInstall";
import { compressWithSavedOptions, showSentHUD } from "./utils/compressNow";
import { getSelectedPaths } from "./utils/files";

export default async function Command() {
  try {
    const app = await getComprestoApp();
    if (!app) {
      await showNotInstalledToast();
      return;
    }

    const paths = await getSelectedPaths();
    if (paths.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No files selected",
        message: "Select files or folders in Finder first",
      });
      return;
    }

    const result = await compressWithSavedOptions(app, paths);
    if (result) await showSentHUD(result);
  } catch (error) {
    await showFailureToast(error, { title: "Could not compress the selected files" });
  }
}
