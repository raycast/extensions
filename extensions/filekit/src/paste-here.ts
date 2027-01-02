import { pasteHere } from "./lib/actions/flows";
import { showFailure } from "./lib/feedback";
import { getTargetFolder } from "./lib/finder/target";
import { getPrefs } from "./lib/prefs";

export default async function Command() {
  const prefs = getPrefs();
  try {
    const target = await getTargetFolder(prefs.defaultFolder);
    await pasteHere(target.path, prefs);
  } catch (error) {
    await showFailure(error);
  }
}
