import { Clipboard, Toast, showHUD, showToast } from "@raycast/api";
import { deliverSmartTextToTv } from "./core/router";

export default async function PasteClipboardCommand() {
  const clip = await Clipboard.readText();
  if (!clip) {
    await showToast({ style: Toast.Style.Failure, title: "Mac clipboard is empty" });
    return;
  }

  try {
    const res = await deliverSmartTextToTv(clip);
    await showHUD(`Pasted to ${res.tv.name} (${res.method})`);
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to paste to TV",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
