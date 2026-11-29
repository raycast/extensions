import { Toast, getPreferenceValues, openExtensionPreferences, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { resolve } from "node:path";

import {
  DEFAULT_FILENAME_TEMPLATE,
  downloadFile,
  ensureUniquePath,
  formatFilename,
  isUsableDirectory,
  resolveFolder,
  todayIso,
} from "./files";
import { MediaKind, describeMedia, fetchTweetMedia, filterMedia } from "./media";
import type { ParsedTweet } from "./tweet-url";

export interface SavedFile {
  path: string;
  kind: MediaKind;
}

export interface SaveResult {
  files: SavedFile[];
  downloadFolder: string;
  toast: Toast;
}

const EMPTY_TITLES = {
  all: "No images or videos in this post",
  images: "No images in this post",
  videos: "No videos in this post",
};

export async function saveTweetMedia(parsed: ParsedTweet): Promise<SaveResult | undefined> {
  const prefs = getPreferenceValues<Preferences>();
  const downloadFolder = resolveFolder(prefs.downloadFolder);

  if (!isUsableDirectory(downloadFolder)) {
    await showFailureToast(`"${downloadFolder}" is not a valid directory.`, {
      title: "Invalid download folder",
      primaryAction: {
        title: "Open Extension Preferences",
        onAction: () => openExtensionPreferences(),
      },
    });
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Resolving post…" });
  try {
    const media = filterMedia(await fetchTweetMedia(parsed), prefs.mediaTypes);
    if (media.length === 0) {
      toast.style = Toast.Style.Failure;
      toast.title = EMPTY_TITLES[prefs.mediaTypes];
      return;
    }

    const targets = prefs.downloadAllMedia ? media : media.slice(0, 1);
    const filenameTemplate = prefs.filenameTemplate || DEFAULT_FILENAME_TEMPLATE;
    const templateHasIndex = filenameTemplate.includes("{index}");
    const files: SavedFile[] = [];

    for (const [i, item] of targets.entries()) {
      const filename = formatFilename(filenameTemplate, {
        username: parsed.username,
        tweetId: parsed.tweetId,
        index: i + 1,
        date: todayIso(),
      });
      const suffix = targets.length > 1 && !templateHasIndex ? `_${i + 1}` : "";
      const destination = ensureUniquePath(resolve(downloadFolder, `${filename}${suffix}.${item.extension}`));

      toast.title = targets.length > 1 ? `Downloading ${i + 1}/${targets.length}…` : "Downloading…";
      await downloadFile(item.url, destination, (fraction) => {
        toast.message = `${Math.round(fraction * 100)}%`;
      });
      files.push({ path: destination, kind: item.kind });
    }

    toast.style = Toast.Style.Success;
    toast.title = `Downloaded ${describeMedia(targets)}`;
    toast.message = "";
    return { files, downloadFolder, toast };
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Download failed" });
  }
}
