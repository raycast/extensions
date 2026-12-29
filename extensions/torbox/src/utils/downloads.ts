import { Clipboard, showToast, Toast } from "@raycast/api";
import { Download, DownloadType } from "../types";
import { getDownloadLink } from "../api/downloads";

export const copyDownloadLink = async (apiKey: string, download: Download, fileId?: number) => {
  try {
    await showToast({ style: Toast.Style.Animated, title: "Getting download link..." });
    const link = await getDownloadLink(apiKey, download.type, download.id, fileId);
    await Clipboard.copy(link);
    await showToast({ style: Toast.Style.Success, title: "Download link copied!" });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to get download link",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const JDOWNLOADER_TYPES: Record<DownloadType, string> = {
  torrent: "torrents",
  webdl: "web_downloads",
  usenet: "usenet_downloads",
};

// Same link as the TorBox dashboard's "Copy JDownloader Link" button. JDownloader's TorBox
// plugin resolves it to the whole download with its folder structure; it holds no API key.
export const getJDownloaderLink = (download: Download): string =>
  `https://torbox.app/download?id=${download.id}&type=${JDOWNLOADER_TYPES[download.type]}&name=${encodeURIComponent(download.name)}`;
