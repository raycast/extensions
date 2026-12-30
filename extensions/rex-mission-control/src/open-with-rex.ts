import { closeMainWindow, getPreferenceValues } from "@raycast/api";
import { ensureRexInstalled, getFinderTargetDirectories, openFoldersInRex, OpenInMode } from "./lib/quick-open";
import { showError } from "./lib/setup";

/** Opens selected Finder items, the frontmost Finder folder, or the home folder in Rex */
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
    await showError(error, "Couldn't Open in Rex");
  }
}
