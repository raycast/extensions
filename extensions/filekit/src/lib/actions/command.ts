import { showFailure } from "../feedback";
import { getSelection } from "../finder/selection";
import { getPrefs, type Preferences } from "../prefs";

/** Runs a no-view command on the Finder selection with consistent error feedback. */
export async function runOnSelection(action: (paths: string[], prefs: Preferences) => Promise<void>): Promise<void> {
  const prefs = getPrefs();
  try {
    await action(await getSelection(), prefs);
  } catch (error) {
    await showFailure(error);
  }
}
