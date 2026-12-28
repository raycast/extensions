import { Clipboard, getSelectedText, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { sendToLens } from "./lib/lens";
import { extractUrlFromText } from "./lib/url";

export default async function Command() {
  const selectedText = await getSelectedText().catch(() => "");

  let url: string | null = null;
  if (selectedText.trim()) {
    url = extractUrlFromText(selectedText);
    if (!url) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No URL in selection",
        message: "Select text containing an http:// or https:// link and try again.",
      });
      return;
    }
  } else {
    const clipboardText = (await Clipboard.readText()) || "";
    url = extractUrlFromText(clipboardText);
    if (!url) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No URL found",
        message: "Copy a link to your clipboard or select one and try again.",
      });
      return;
    }
  }

  try {
    await sendToLens(url);
  } catch (error) {
    await showFailureToast(error, { title: "Could not send to Lens" });
  }
}
