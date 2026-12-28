import fs from "node:fs";
import { detectSource, hostnameOf } from "./detect.js";
import { AbortError, type OnSpawn } from "./run.js";
import { siteOf } from "./site.js";
import type { Video } from "../types.js";
import { fetchVideoInfo } from "./ytdlp.js";

// A video on a site `detectSource` has no list of: yt-dlp reads hundreds more (TED, Loom, Bandcamp, PeerTube). Free of
// Raycast, so the worker can ask as well (a link of Download Links is asked about when its turn comes).

/** yt-dlp's extractors that read any page, and those of news articles, where the video goes with a text. */
const PAGE_EXTRACTOR = /^(?:generic|html5mediaembed)$|article/i;

/**
 * True when the video or sound yt-dlp found is what the link is for: one item, read by an extractor of the link's own
 * site. Not a page that only embeds a video from elsewhere, nor one with several.
 */
export function isSiteVideo(url: string, video: Video): boolean {
  if (video.playlist_index != null || !video.formats?.length) return false;
  if (!video.extractor_key || PAGE_EXTRACTOR.test(video.extractor_key)) return false;
  // Where yt-dlp ended up: an embedded player's address is the other site's.
  const page = video.webpage_url || url;
  return hostnameOf(page) === hostnameOf(url) || (siteOf(page) !== "" && siteOf(page) === siteOf(url));
}

/** How long a site has to answer. A page yt-dlp doesn't know is told without asking the site at all. */
const PROBE_MS = 45_000;

type SiteVideoOptions = {
  signal?: AbortSignal;
  forceIpv4?: boolean;
  denoPath?: string;
  useConfig?: boolean;
  onSpawn?: OnSpawn;
};

/**
 * Ask yt-dlp whether a link of an unknown site is a video of that site (`isSiteVideo`): its details when it is. Its
 * generic page reader is left out, so an ordinary page costs no request and nothing it embeds is followed. Undefined
 * without yt-dlp and when it gives no answer; only an abort throws. No login is used. The URL must already be validated
 * and normalized.
 */
export async function findSiteVideo(
  binaryPath: string,
  url: string,
  o: SiteVideoOptions = {},
): Promise<Video | undefined> {
  if (detectSource(url) !== "webpage" || !binaryPath || !fs.existsSync(binaryPath)) return undefined;
  try {
    const video = await fetchVideoInfo(binaryPath, url, !!o.forceIpv4, o.denoPath, {
      signal: o.signal,
      timeoutMs: PROBE_MS,
      knownSitesOnly: true,
      useConfig: o.useConfig,
      onSpawn: o.onSpawn,
    });
    return isSiteVideo(url, video) ? video : undefined;
  } catch (error) {
    if (error instanceof AbortError) throw error;
    return undefined;
  }
}

/** Whether `findSiteVideo` finds one. */
export async function readSiteVideo(binaryPath: string, url: string, o: SiteVideoOptions = {}): Promise<boolean> {
  return (await findSiteVideo(binaryPath, url, o)) !== undefined;
}
