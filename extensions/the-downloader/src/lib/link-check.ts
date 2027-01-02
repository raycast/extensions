import type { SourceType } from "../types.js";
import type { BatchLinkType } from "./batch.js";
import { detectSource } from "./detect.js";
import { unattendedSource } from "./filetype.js";
import { plural } from "./format.js";
import { PostMedia, readPostMedia } from "./post-media.js";
import type { OnSpawn } from "./run.js";
import { findSiteVideo } from "./site-video.js";

// What a link whose address doesn't tell turns out to be: photos or a video in a post, a video or a gallery instead of a
// page. Free of Raycast: Download Links asks about the links picked in it, and the worker about the rest.

export type LinkFound = {
  /** What a download nobody chooses a type for takes it as (`unattendedSource`). */
  source: SourceType;
  media?: PostMedia;
  /** yt-dlp read the page as a video of its own site, or as sound alone. */
  siteVideo?: "video" | "audio";
};

/** The tools to ask, each left out where it can't be of use. */
export type LinkCheckTools = {
  gallery?: { binaryPath: string; cookiesFromBrowser?: string };
  video?: {
    binaryPath: string;
    forceIpv4?: boolean;
    denoPath?: string;
    useConfig?: boolean;
    cookiesFromBrowser?: string;
    loginIfRefused?: string;
  };
};

/** Ask gallery-dl and yt-dlp what the link holds. Neither's failure is one here; only an abort rejects. */
export async function checkLink(
  url: string,
  tools: LinkCheckTools,
  o: { signal?: AbortSignal; onSpawn?: OnSpawn } = {},
): Promise<LinkFound> {
  const { gallery, video } = tools;
  // Both are waited for, also when a stop ends them: neither tool may outlive the one who asked.
  const [media, site] = await Promise.allSettled([
    gallery
      ? readPostMedia(gallery.binaryPath, url, { ...o, cookiesFromBrowser: gallery.cookiesFromBrowser })
      : undefined,
    video
      ? findSiteVideo(video.binaryPath, url, {
          ...o,
          forceIpv4: video.forceIpv4,
          denoPath: video.denoPath,
          useConfig: video.useConfig,
          loginIfRefused: video.loginIfRefused ?? video.cookiesFromBrowser,
        })
      : undefined,
  ]);
  if (media.status === "rejected") throw media.reason;
  if (site.status === "rejected") throw site.reason;
  const siteVideo = site.value && (site.value.formats?.every((f) => f.vcodec === "none") ? "audio" : "video");
  return { source: unattendedSource(detectSource(url), url, media.value, !!siteVideo), media: media.value, siteVideo };
}

/**
 * What Download Links shows of it in place of the type the address suggested; undefined when nothing more is known.
 * Without a `type`, the link has nothing to download.
 */
export function foundLabel({
  source,
  media,
  siteVideo,
}: LinkFound): { text: string; type?: BatchLinkType } | undefined {
  if (source === "gallery" && media) {
    const { photos, videos, more } = media;
    if (more && photos > 0 && videos > 0) return { text: `${photos + videos}+ Files`, type: "gallery" };
    const count = (n: number, noun: string) => (more ? `${n}+ ${noun}s` : plural(n, noun));
    const parts = [photos > 0 ? count(photos, "Image") : "", videos > 0 ? count(videos, "Video") : ""];
    return { text: parts.filter(Boolean).join(", "), type: "gallery" };
  }
  if (source !== "video") return undefined;
  if (siteVideo) return { text: siteVideo === "audio" ? "Audio" : "Video", type: "video" };
  if (!media || media.unread) return undefined;
  if (media.videos > 0) return { text: "Video", type: "video" };
  return media.galleries > 0 ? undefined : { text: "No Media Found", type: undefined };
}

type CheckedLink = { key: string; url: string; site: string };
export type LinkCheckState<Found> = { state: "waiting" | "checking" } | { state: "done"; found: Found | undefined };

/**
 * The links being asked about while they are listed: each once, `atOnce` at a time and one per site, as a batch
 * downloads them. `onChange` after anything `get` would answer differently.
 */
export class LinkChecks<Found> {
  private readonly known = new Map<string, LinkCheckState<Found>>();
  private queue: CheckedLink[] = [];
  private readonly running = new Map<string, { site: string; controller: AbortController }>();

  constructor(
    private readonly o: {
      check: (url: string, signal: AbortSignal) => Promise<Found | undefined>;
      atOnce: number;
      onChange: () => void;
    },
  ) {}

  get(key: string): LinkCheckState<Found> | undefined {
    return this.known.get(key);
  }

  /** The links to know about now, in order. One no longer among them isn't started; one being asked about goes on. */
  want(links: CheckedLink[]): void {
    for (const { key } of this.queue) this.known.delete(key);
    this.queue = links.filter(({ key }) => !this.known.has(key));
    for (const { key } of this.queue) this.known.set(key, { state: "waiting" });
    this.next();
    this.o.onChange();
  }

  /** End everything that runs or waits. What is known stays, and `want` starts again. */
  stop(): void {
    for (const { key } of this.queue) this.known.delete(key);
    this.queue = [];
    for (const [key, { controller }] of this.running) {
      this.known.delete(key);
      controller.abort();
    }
    this.running.clear();
  }

  private next(): void {
    while (this.running.size < this.o.atOnce) {
      const busy = new Set([...this.running.values()].map(({ site }) => site));
      const at = this.queue.findIndex(({ site }) => !busy.has(site));
      if (at < 0) return;
      void this.run(this.queue.splice(at, 1)[0]);
    }
  }

  private async run({ key, url, site }: CheckedLink): Promise<void> {
    const controller = new AbortController();
    this.running.set(key, { site, controller });
    this.known.set(key, { state: "checking" });
    const found = await this.o.check(url, controller.signal).catch(() => undefined);
    // Stopped meanwhile: another check of the same link may be running already.
    if (controller.signal.aborted) return;
    this.running.delete(key);
    this.known.set(key, { state: "done", found });
    this.next();
    this.o.onChange();
  }
}
