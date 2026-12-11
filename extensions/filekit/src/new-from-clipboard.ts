import type { LaunchProps } from "@raycast/api";
import { detectClipboard } from "./lib/clipboard/detect";
import { readClipboard } from "./lib/clipboard/read";
import { saveClipboard } from "./lib/clipboard/save";
import { showFailure } from "./lib/feedback";
import { getTargetFolder } from "./lib/finder/target";
import { getPrefs } from "./lib/prefs";

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewFromClipboard }>) {
  const prefs = getPrefs();
  try {
    const target = await getTargetFolder(prefs.defaultFolder);
    const snapshot = await readClipboard();
    await saveClipboard(snapshot, detectClipboard(snapshot), target.path, prefs, { typedName: props.arguments.name });
  } catch (error) {
    await showFailure(error);
  }
}
