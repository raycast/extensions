import { detectClipboard } from "../clipboard/detect";
import { readClipboard } from "../clipboard/read";
import { saveClipboard } from "../clipboard/save";
import { showFailure } from "../feedback";
import { getTargetFolder } from "../finder/target";
import { getPrefs } from "../prefs";

/** Saves the clipboard as a file in the Finder folder, detecting its type. */
export async function newFromClipboard() {
  const prefs = getPrefs();
  try {
    const target = await getTargetFolder(prefs.defaultFolder);
    const snapshot = await readClipboard();
    await saveClipboard(snapshot, detectClipboard(snapshot), target.path, prefs);
  } catch (error) {
    await showFailure(error);
  }
}
