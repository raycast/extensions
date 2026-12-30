import { Toast, openExtensionPreferences, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

import { downloadMediaFile, fetchTweetMedia, formatFilename, todayIso } from "./twitter";
import type { MediaKind, ParsedTweet } from "./twitter";

export interface SavedFile {
  path: string;
  kind: MediaKind;
}

export function resolveFolder(preference: string | undefined): string {
  const value = preference?.trim();
  if (!value) return resolve(homedir(), "Downloads");
  if (value.startsWith("~")) return resolve(homedir(), value.slice(1).replace(/^[\\/]+/, ""));
  return value;
}

function isUsableDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

const EMPTY_TITLES = {
  all: "No images or videos in this post",
  images: "No images in this post",
  videos: "No videos in this post",
};

export async function saveTweetMedia(parsed: ParsedTweet, prefs: Preferences, downloadFolder: string) {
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
    const filter = prefs.mediaTypes ?? "all";
    const media = await fetchTweetMedia(parsed, filter);
    if (!media.length) {
      toast.style = Toast.Style.Failure;
      toast.title = EMPTY_TITLES[filter];
      return;
    }

    const targets = prefs.downloadAllMedia === false ? media.slice(0, 1) : media;
    const template = prefs.filenameTemplate || "{username}_{tweetId}";
    const date = todayIso();
    let lastFile: SavedFile | undefined;
    for (const [i, item] of targets.entries()) {
      const filename = formatFilename(template, { ...parsed, index: i + 1, date });
      const suffix = targets.length > 1 && !template.includes("{index}") ? `_${i + 1}` : "";
      const destination = resolve(downloadFolder, `${filename}${suffix}.${item.extension}`);
      toast.title = targets.length > 1 ? `Downloading ${i + 1}/${targets.length}…` : "Downloading…";
      toast.message = "";
      const path = await downloadMediaFile(item.url, destination, (fraction) => {
        toast.message = `${Math.round(fraction * 100)}%`;
      });
      lastFile = { path, kind: item.kind };
    }

    const images = targets.filter((item) => item.kind === "image").length;
    const videos = targets.length - images;
    const counts = [
      images ? `${images} image${images === 1 ? "" : "s"}` : "",
      videos ? `${videos} video${videos === 1 ? "" : "s"}` : "",
    ].filter(Boolean);
    toast.style = Toast.Style.Success;
    toast.title = `Downloaded ${counts.join(" and ")}`;
    toast.message = "";
    return lastFile && { lastFile, toast };
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Download failed" });
  }
}
