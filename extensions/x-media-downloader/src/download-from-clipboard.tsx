import { Clipboard, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { saveTweetMedia } from "./lib/save-tweet-media";
import { parseTweetUrl } from "./lib/tweet-url";

export default async function DownloadFromClipboard() {
  const parsed = parseTweetUrl(await Clipboard.readText());
  if (!parsed) {
    await showFailureToast("Copy an X/Twitter post URL first.", { title: "No post URL on clipboard" });
    return;
  }

  const result = await saveTweetMedia(parsed);
  if (!result) return;

  const lastFile = result.files[result.files.length - 1];
  result.toast.primaryAction = {
    title: "Show in Finder",
    onAction: () => open(result.downloadFolder),
  };
  result.toast.secondaryAction = {
    title: "Open File",
    onAction: () => open(lastFile.path),
  };
}
