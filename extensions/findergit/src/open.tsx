import { getSelectedFinderItems, LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { say } from "./components/say";
import { openInFinderGit } from "./lib/findergit";
import { typedPath } from "./lib/typed-path";

/** The folder of the front window, empty when there is no window or it shows no folder (Recents, a search). */
const FRONT_FOLDER = `
tell application "Finder"
  if (count of Finder windows) is 0 then return ""
  try
    return POSIX path of (target of front Finder window as alias)
  on error
    return ""
  end try
end tell`;

type Place = { path: string; others: number };

/** What is selected in the Finder, else the folder in front. */
async function inFinder(): Promise<Place | null> {
  // it fails when the Finder is not the app in front: the folder it shows is still there to ask for
  const selected = await getSelectedFinderItems().catch(() => []);
  if (selected.length > 0) return { path: selected[0].path, others: selected.length - 1 };
  const folder = await runAppleScript(FRONT_FOLDER);
  return folder ? { path: folder, others: 0 } : null;
}

export default async function Command(props: LaunchProps<{ arguments: Arguments.Open }>) {
  const typed = props.arguments.path?.trim();
  let place: Place | null;
  try {
    place = typed ? { path: typedPath(typed), others: 0 } : await inFinder();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Ask the Finder" });
    return;
  }
  if (!place) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Folder in Front",
      message: "Select something in the Finder, or type a path after the command.",
    });
    return;
  }
  try {
    await openInFinderGit(place.path);
    if (place.others > 0) await showHUD("Opened the first of the selected items in FinderGit");
  } catch (error) {
    await say(error);
  }
}
