import { Clipboard, closeMainWindow, LaunchProps, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { isLikelyUrl, openInArdia, toUrl } from "./lib";

export default async function Command(props: LaunchProps<{ arguments: Arguments.OpenInArdia }>) {
  try {
    let target = props.arguments.url?.trim() || props.fallbackText?.trim();
    if (!target) {
      const clipboard = (await Clipboard.readText())?.trim();
      if (clipboard && isLikelyUrl(clipboard)) target = clipboard;
    }
    if (!target) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No URL",
        message: "Type a URL or search, or copy a URL to the clipboard",
      });
      return;
    }
    await closeMainWindow();
    await openInArdia(toUrl(target));
  } catch (e) {
    await showFailureToast(e, { title: "Could not open URL" });
  }
}
