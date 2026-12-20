import { getSelectedText, showToast, Toast } from "@raycast/api";
import { openTrawlerSearch } from "./trawler";

export default async function Command() {
  let text = "";
  try {
    text = await getSelectedText();
  } catch {
    // No text selected, or Raycast isn't allowed to read the selection.
  }
  // One line, and short enough to be a search rather than a paragraph.
  // Cut by whole characters, so an emoji at the end is never split in half.
  const query = Array.from(text.replace(/\s+/g, " ").trim()).slice(0, 200).join("");
  if (!query) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No text selected",
      message: "Select some text in any app, then run Search Selected Text.",
    });
    return;
  }
  await openTrawlerSearch(query);
}
