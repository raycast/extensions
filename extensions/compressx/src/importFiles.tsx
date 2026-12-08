import { open, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { buildDeeplink } from "./utils/deeplink";
import { getComprestoApp, showNotInstalledToast } from "./utils/checkInstall";
import { getSelectedPaths, pluralize } from "./utils/files";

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

    await open(buildDeeplink("import", paths));
    await showHUD(`Imported ${pluralize(paths.length, "item")} into Compresto`);
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Compresto" });
  }
}
