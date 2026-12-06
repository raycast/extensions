import { openInGitClient } from "./lib/actions/flows";
import { showFailure } from "./lib/feedback";
import { isFileKitError } from "./lib/errors";
import { getSelection } from "./lib/finder/selection";
import { getTargetFolder } from "./lib/finder/target";
import { getPrefs } from "./lib/prefs";

/** Opens the git project of the selection, or of the Finder window's folder when nothing is selected. */
export default async function Command() {
  const prefs = getPrefs();
  try {
    let paths: string[];
    try {
      paths = await getSelection();
    } catch (error) {
      if (!isFileKitError(error) || error.code !== "selection-empty") throw error;
      paths = [(await getTargetFolder(prefs.defaultFolder)).path];
    }
    await openInGitClient(paths, prefs);
  } catch (error) {
    await showFailure(error);
  }
}
