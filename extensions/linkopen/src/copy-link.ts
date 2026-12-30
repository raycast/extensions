import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { isAppLink, toLink } from "./link";

export async function copyLink(appLink: string, auto = true) {
  try {
    await Clipboard.copy(toLink(appLink, auto));
    await showHUD("Copied LinkOpen Link");
  } catch (error) {
    await showFailureToast(error, { title: "Could not copy the LinkOpen link" });
  }
}

// Copies the LinkOpen link for the app link in the text, or says that there isn't one
export async function convertText(reading: Promise<string | undefined>, problem: { title: string; message: string }) {
  // Raycast rejects when it can't read any text, such as when nothing is selected
  const text = await reading.catch(() => undefined);

  if (isAppLink(text)) await copyLink(text);
  else await showToast({ style: Toast.Style.Failure, ...problem });
}
