import { Clipboard, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { addToReadingList } from "./safari";
import { readingListUrl } from "./url";

export default async function Command() {
  try {
    await addToReadingList(readingListUrl(await Clipboard.readText()));
    await showHUD("Added to Reading List");
  } catch (error) {
    await showFailureToast(error, { title: "Failed to add to Reading List" });
  }
}
