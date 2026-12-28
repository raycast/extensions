import { closeMainWindow, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { OpenInMode } from "./utils/applescript";
import { ensureRexInstalled, getFinderTargetDirectories, openFoldersInRex } from "./utils/rex";

export default async function Command() {
  try {
    if (!(await ensureRexInstalled())) {
      return;
    }

    const { openIn } = getPreferenceValues<Preferences.OpenWithRex>();
    const mode: OpenInMode = openIn === "session" ? "session" : "tab";

    const directories = await getFinderTargetDirectories();
    await closeMainWindow();
    await openFoldersInRex(directories, mode);
  } catch (error) {
    await showFailureToast(error, { title: "Failed to open in Rex" });
  }
}
