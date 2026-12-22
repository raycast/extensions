import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { addToReadingList } from "./safari";
import { readingListUrl } from "./url";

export default async function Command() {
  try {
    await addToReadingList(readingListUrl(await Clipboard.readText()));
    await showHUD("Added to Reading List");
  } catch (error) {
    await showToast(
      Toast.Style.Failure,
      "Failed to add to Reading List",
      error instanceof Error ? error.message : undefined,
    );
  }
}
