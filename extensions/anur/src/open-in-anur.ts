import { getSelectedFinderItems, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { basename } from "path";
import { openInAnur } from "./anur";

export default async function Command() {
  let items: { path: string }[] = [];
  try {
    items = await getSelectedFinderItems();
  } catch {
    // Finder isn't in front, or nothing is selected.
  }
  const item = items[0];
  if (!item) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing selected in Finder",
      message: "Select a folder or a Markdown note, then try again.",
    });
    return;
  }
  try {
    if (await openInAnur(item.path)) await showHUD(`Opening ${basename(item.path)} in Anur`);
  } catch (error) {
    await showFailureToast(error, { title: `Couldn't open ${basename(item.path)} in Anur` });
  }
}
