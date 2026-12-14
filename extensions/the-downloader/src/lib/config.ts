import { getPreferenceValues } from "@raycast/api";
import { resolveVideoBrowser } from "./browsers.js";
import { usesGalleryLogin } from "./detect.js";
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
  };
}
