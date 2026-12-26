import { openInTerminal } from "./lib/actions/flows";
import { showFailure } from "./lib/feedback";
import { isFileKitError } from "./lib/errors";
import { getSelection } from "./lib/finder/selection";
import { getTargetFolder } from "./lib/finder/target";
import { getPrefs } from "./lib/prefs";

/** Opens the selected folder (or the selected file's folder). With nothing selected, the Finder window's folder. */
export default async function Command() {
  const prefs = getPrefs();
  try {
    let paths: string[];
    try {
      paths = await getSelection();
    } catch (error) {
      if (!isFileKitError(error) || error.code !== "selection-empty") {
        throw error;
      }
      paths = [(await getTargetFolder(prefs.defaultFolder)).path];
    }
    await openInTerminal(paths, prefs);
  } catch (error) {
    await showFailure(error);
  }
}
