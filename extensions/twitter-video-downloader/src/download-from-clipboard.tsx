import { Clipboard, getPreferenceValues, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { resolveFolder, saveTweetMedia } from "./lib/save-tweet-media";
import { parseTweetUrl } from "./lib/twitter";

export default async function DownloadFromClipboard() {
  const parsed = parseTweetUrl(await Clipboard.readText());
  if (!parsed) {
    await showFailureToast("Copy an X/Twitter status URL first.", {
      title: "No post URL on clipboard",
    });
    return;
  }

  const prefs = getPreferenceValues<Preferences>();
  const downloadFolder = resolveFolder(prefs.downloadFolder);
  const result = await saveTweetMedia(parsed, prefs, downloadFolder);
  if (!result) return;

  const { lastFile, toast } = result;
  toast.primaryAction = {
    title: "Open Download Folder",
    onAction: () => open(downloadFolder),
  };
  toast.secondaryAction = {
    title: "Open File",
    onAction: () => open(lastFile.path),
  };
}
