import { Clipboard, getSelectedText, showToast, Toast } from "@raycast/api";
import { sendToLens } from "./lib/lens";
import { extractUrlFromText } from "./lib/url";

export default async function Command() {
  const selectedText = await getSelectedText().catch(() => "");

  if (selectedText.trim()) {
    const url = extractUrlFromText(selectedText);
    if (!url) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No URL in selection",
        message: "Select text containing an http:// or https:// link and try again.",
      });
      return;
    }
    await sendToLens(url);
    return;
  }

  const clipboardText = (await Clipboard.readText()) || "";
  const url = extractUrlFromText(clipboardText);
  if (!url) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No URL found",
      message: "Copy a link to your clipboard or select one and try again.",
    });
    return;
  }

  await sendToLens(url);
}
