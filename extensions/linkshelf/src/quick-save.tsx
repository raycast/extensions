import { Clipboard, showHUD } from "@raycast/api";
import { accountKey, ApiError, reportError, saveBookmark } from "./services/api";
import { webUrl } from "./services/validation";

export default async function SaveClipboardURL() {
  try {
    const key = accountKey();
    if (!key) throw new ApiError("auth");
    const url = webUrl(await Clipboard.readText().catch(() => undefined));
    if (!url) {
      await showHUD("Copy an HTTP or HTTPS URL first");
      return;
    }
    const duplicate = await saveBookmark(key, { url });
    await showHUD(duplicate ? "Bookmark already saved" : "Saved to LinkShelf");
  } catch (error) {
    await reportError(error);
  }
}
