import { showToast, Toast } from "@raycast/api";
import { count } from "./lib/count";
import { formatCount, readFromSelection, readFromClipboard } from "./utils";

export default async function Command() {
  let content = await readFromSelection(false);
  if (!content) {
    content = await readFromClipboard(false);
  }
  const { words, letters } = count(content, true);
  await showToast({
    style: Toast.Style.Success,
    title: `${formatCount(words, "word")} · ${formatCount(letters, "letter")}`,
  });
}
