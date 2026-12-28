import { closeMainWindow, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { OpenInMode } from "./utils/applescript";
import { ensureRexInstalled, getFinderTargetDirectories, openFoldersInRex } from "./utils/rex";

export default async function Command() {
  if (!(await ensureRexInstalled())) {
    return;
  }

  const { openIn } = getPreferenceValues<Preferences.OpenWithRex>();
  const mode: OpenInMode = openIn === "session" ? "session" : "tab";

  try {
    const directories = await getFinderTargetDirectories();
    await closeMainWindow();
    await openFoldersInRex(directories, mode);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to open in Rex",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
