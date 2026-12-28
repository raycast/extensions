import fs from "node:fs";
import { isVideoPage } from "../lib/detect.js";
import { runtimeFor } from "../lib/tool-setup.js";
import { AI_LOGIN_HINT, errorSummary } from "../lib/run.js";
import { linkInfoForAI } from "../lib/link-chat.js";
import { isPostWithoutVideo, linkKindOf, loadLinkContext } from "../lib/link-loader.js";
import { videoToLink } from "../lib/sources/video.js";
import { isValidUrl, normalizeUrl } from "../lib/url.js";
import { fetchVideoOrUpcomingInfo } from "../lib/ytdlp.js";
import { liveStatusOf } from "../lib/live-form.js";
import { forceIpv4, getDenoPath, getIdleTimeoutMs, getytdlPath } from "../utils.js";
import { settleOnStart } from "../lib/jobs/env.js";

type Input = {
  /**
   * The link: a video (YouTube, TikTok, X, Vimeo…), a social post (Instagram, Reddit, Pinterest…) or any web page or article.
   */
  url: string;
};

/**
 * Only for how a link is doing or what it is — not for summaries or its
 * content (read-link does those). Details and statistics without the text: title, author or
 * channel, site, date, views, likes, comments, engagement rates, chapters,
 * tags and description — and for videos, which caption languages exist.
 */
export default async function tool(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  // The interactive commands gate URLs through isValidUrl; this model-driven
  // entry point must too (defense in depth against a prompt-injected value).
  const raw = typeof input.url === "string" ? input.url.trim() : "";
  if (!raw || !isValidUrl(raw)) throw new Error("Invalid URL — provide an http(s) link.");
  const url = new URL(normalizeUrl(raw)).href;
  if (linkKindOf(url) !== "video") return linkInfoForAI(await loadLinkContext(url, { archiveFallback: true }));

  // Videos: metadata only — no need to wait for the captions.
  const ytdlPath = getytdlPath();
  if (!fs.existsSync(ytdlPath) && !isVideoPage(url)) {
    throw new Error("yt-dlp is not installed. Open The Downloader → Check Tools → yt-dlp.");
  }
  // A stream that hasn't started gets a second look, which tells when it is scheduled to. Without yt-dlp's
  // configuration file, which may hold a login: the link may come from a text the model read.
  const video = await fetchVideoOrUpcomingInfo(ytdlPath, url, forceIpv4, runtimeFor(url, getDenoPath()), {
    timeoutMs: getIdleTimeoutMs(),
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (isPostWithoutVideo(url, message) || isVideoPage(url)) return undefined;
    throw new Error(
      errorSummary(message, 500, {
        loginHint: AI_LOGIN_HINT,
        videoSite: true,
      }),
    );
  });
  // A post of photos or text: read as the post it is. A talk's page yt-dlp can't read: as the page.
  if (!video) return linkInfoForAI(await loadLinkContext(url, { archiveFallback: isVideoPage(url) }));
  const info = linkInfoForAI(videoToLink(url, video, { segments: [] }));
  switch (liveStatusOf(video)) {
    case "live":
    case "upcoming":
      return `${info}\nThis is a live or upcoming stream; its transcript can't be read yet. It can be recorded from the Download command (Record Live Stream, or Record When It Starts for one that hasn't started).\n`;
    case "ended":
      return `${info}\nThis stream just ended; its recording isn't ready yet, so neither it nor its transcript can be downloaded until it is.\n`;
    default:
      return info;
  }
}
