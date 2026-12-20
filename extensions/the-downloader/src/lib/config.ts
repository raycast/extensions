import { getPreferenceValues } from "@raycast/api";
import { resolveVideoBrowser } from "./browsers.js";
import { usesGalleryLogin } from "./detect.js";
import { FileName, FileNameRead, fileNameOrDefault, forMedia, readFileName } from "./file-name.js";
import { SponsorCut, parseSponsorCut } from "./sponsorblock.js";

export { videoFormatSelector } from "./video-format.js";

export type VideoMediaType = "video" | "audio";

/** Per-content-type download defaults, read from extension preferences. */
export type DownloaderConfig = {
  videoMediaType: VideoMediaType;
  videoQuality: string;
  videoContainer: string;
  audioFormat: string;
  webpageSaveMode: string;
};

/** Read the per-content-type download defaults from extension preferences. */
export function getConfig(): DownloaderConfig {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return {
    videoMediaType: prefs.videoMediaType,
    videoQuality: prefs.videoQuality,
    videoContainer: prefs.videoContainer,
    audioFormat: prefs.audioFormat,
    webpageSaveMode: prefs.webpageSaveMode,
  };
}

/** The yt-dlp options that come straight from preferences, for every video, audio and thumbnail download. */
export type VideoExtras = {
  /** The browser whose logins yt-dlp uses: with Video: Browser Cookies on, or for a video on a gallery site. */
  cookiesFromBrowser?: string;
  /** Why the chosen browser can't be used (no profile found, empty custom spec). The download shouldn't start. */
  cookieWarning?: string;
  embedMetadata: boolean;
  /** Which SponsorBlock segments are cut out of YouTube downloads. */
  sponsorCut: SponsorCut;
  forceIpv4: boolean;
  /**
   * The Video: File Name template, for a video (see `forMedia` for audio). Optional so that a caller which builds
   * extras by hand gets the default.
   */
  fileName?: FileName;
  /**
   * Advanced: Use yt-dlp Config File: let yt-dlp read its own configuration file. Optional, and absent means ignored
   * (`ytDlpLead`).
   */
  useConfig?: boolean;
};

/**
 * The yt-dlp options for downloading `url`. A video on a gallery site (a
 * Reddit video, an Instagram reel) gets the login Cookies from Browser gives
 * gallery-dl there, even with Video: Browser Cookies off.
 */
export function getVideoExtras(url?: string): VideoExtras {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const useLogin = prefs.videoCookies || (url !== undefined && usesGalleryLogin(url));
  const browser = useLogin
    ? resolveVideoBrowser(prefs.cookiesFromBrowser ?? "", prefs.cookiesFromBrowserCustom)
    : undefined;
  return {
    cookiesFromBrowser: browser?.spec || undefined,
    cookieWarning: browser?.warning,
    embedMetadata: !!prefs.videoEmbedMetadata,
    sponsorCut: parseSponsorCut(prefs.videoSponsorBlock),
    forceIpv4: !!prefs.forceIpv4,
    fileName: fileNameOrDefault(prefs.videoFileName),
    useConfig: ytdlpConfigUsed(),
  };
}

/**
 * Whether yt-dlp may read its configuration file (Advanced: Use yt-dlp Config File). For the runs that take no other
 * video options: link details, a playlist's listing, a transcript, Check Tools' test link.
 */
export function ytdlpConfigUsed(): boolean {
  return getPreferenceValues<ExtensionPreferences>().useYtdlpConfig === true;
}

/** The Video: File Name preference as read: the template, or the text that couldn't be one (for Check Tools). */
export function fileNameSetting(): FileNameRead {
  return readFileName(getPreferenceValues<ExtensionPreferences>().videoFileName);
}

/** The Video: File Name template for a download of `audio` or video. */
export function videoFileName(audio: boolean): FileName {
  return forMedia(fileNameOrDefault(getPreferenceValues<ExtensionPreferences>().videoFileName), audio);
}
