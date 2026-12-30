import { type BatchLink, type BatchLinkType, batchCapText } from "../batch.js";
import type { DownloaderConfig, VideoExtras } from "../config.js";
import { galleryVideoExtractors, isYouTube, mayHoldImages } from "../detect.js";
import { defaultPageSave, videoFormatLabel } from "../download-parts.js";
import { isMarkdownMode } from "../filetype.js";
import type { RateLimitCheck } from "../rate-limit.js";
import { customName, forMedia } from "../file-name.js";
import { composeVideoFormat } from "../video-format.js";
import { outputTemplateIn } from "../ytdlp.js";
import { AlreadyRunningError, NewJob, RivalState } from "./client.js";
import type { FileJobSpec, JobSpec } from "./files.js";
import { fileJob, galleryJob, galleryLoginHint, websiteJob } from "./other-jobs.js";
import { videoJob } from "./video-job.js";

// Download Links: each picked link becomes its own background job, built from the preferences the way Fast Download
// builds one. A link whose address doesn't tell what it is, and that wasn't asked about in the list, is asked about by
// its worker. The jobs only wait in the queue: this command does not watch them, and the settle step settles each one
// as it ends.

/** The dropdown above the links: video links as the preferences say, or as video or audio whatever they say. */
export type MediaChoice = "prefs" | "video" | "audio";

/** What the jobs are built from: the preferences, read once (see `readBatchSettings`). */
export type BatchSettings = {
  /** The Download Folder. */
  folder: string;
  /** Where webpages saved as Markdown go. */
  markdownFolder: string;
  config: DownloaderConfig;
  webpage: { markdownImages: boolean; linkedFiles: boolean };
  tools: { ytdlp: string; ffmpeg: string; ffprobe: string; deno?: string; galleryDl: string; monolith: string };
  idleMs: number;
  /** The yt-dlp options from preferences for one link (a video on a gallery site gets the gallery login). */
  extrasOf: (url: string) => VideoExtras;
  /** The browser gallery-dl takes logins from (Cookies from Browser). */
  galleryBrowser: { spec: string; label: string; warning?: string };
  /** `limitsEnabled()`: one job per site of the batch at a time, and the pauses. */
  limits: boolean;
  /** `playlistSleep()`: the pauses before each video, with the limits on. */
  sleep?: { requests: number; interval: number; maxInterval: number };
  /** `galleryLimits()`. */
  gallery: { maxFiles?: number; sleep?: string; sleepRequest?: number };
  /**
   * The download archive of a video link that may turn out to be a list (`preparePlaylistArchive`): with it the
   * worker stops after the first video and says the list has more.
   */
  archiveFor: (url: string, kind: "video" | "audio") => string | undefined;
  /** The notification preference: the batch's one notification, at its end. */
  notify: boolean;
};

/** What every job of one batch carries. */
export type BatchTag = NonNullable<JobSpec["batch"]>;

/** The media type a video link is downloaded as. */
export function mediaTypeOf(settings: BatchSettings, media: MediaChoice): "video" | "audio" {
  return media === "prefs" ? (settings.config.videoMediaType === "audio" ? "audio" : "video") : media;
}

/** Whether a link's images are wanted, where it may have some. Audio Only asks for sound: a post's photos are not it. */
function takesImages(url: string, media: MediaChoice): boolean {
  return media !== "audio" && mayHoldImages(url);
}

/** What a link is downloaded as: what it turned out to be once the tools were asked, else what its address says. */
function kindOf({ url, type, found }: BatchLink, media: MediaChoice): BatchLinkType {
  if (type === "webpage" && found === "video") return "video";
  return found === "gallery" && takesImages(url, media) ? "gallery" : type;
}

/**
 * The wait before a batch's direct file asks its site (F9), in ms: 1 to 3 s at random with the limits on, as a batch's
 * videos and galleries wait through their tools' own sleeps; none with the limits off. `random` is for tests.
 */
export function filePoliteWaitMs(limits: boolean, random: () => number = Math.random): number | undefined {
  return limits ? Math.round(1000 + random() * 2000) : undefined;
}

/** A web page's save as a batch makes it (see `defaultPageSave`). */
export function pageSave(settings: BatchSettings): NonNullable<FileJobSpec["page"]> {
  return defaultPageSave({
    mode: settings.config.webpageSaveMode,
    markdownImages: settings.webpage.markdownImages,
    linkedFiles: settings.webpage.linkedFiles,
    monolithPath: settings.tools.monolith,
    idleMs: settings.idleMs,
    folder: settings.folder,
    markdownFolder: settings.markdownFolder,
  });
}

/** The tag a link's job gets: the batch, the link's site, and whether its site's jobs go one at a time. */
export function batchTag(o: { id: string; size: number; site: string; settings: BatchSettings }): BatchTag {
  return { id: o.id, size: o.size, site: o.site, oneAtATime: o.settings.limits, notify: o.settings.notify };
}

/**
 * The job for one link of a batch. A video takes one video: `--no-playlist` keeps a `watch?v=…&list=…` link to its
 * video, and a link that turns out to be a list gives its first item (`playlist: { maxItems: 1 }`). A link on a
 * site other than YouTube may be such a list (YouTube's lists are known by their address and refused before): it
 * gets the list's download archive, so yt-dlp stops after one video (`--max-downloads 1`) and the result says
 * there are more. A live stream is not recorded: the job fails as a live link does in Fast Download.
 */
export function batchJob(o: {
  link: BatchLink;
  settings: BatchSettings;
  media: MediaChoice;
  rateCheck: RateLimitCheck;
  tag: BatchTag;
}): NewJob {
  const { link, settings, tag } = o;
  const { url } = link;
  const gallery = {
    binaryPath: settings.tools.galleryDl,
    options: {
      url,
      destination: settings.folder,
      cookiesFromBrowser: settings.galleryBrowser.spec || undefined,
      ...settings.gallery,
      idleMs: settings.idleMs,
    },
    titles: { done: "Downloaded", failed: "Download Failed" },
    loginHint: galleryLoginHint(settings.galleryBrowser.label || undefined),
  };
  const mayBeImages = takesImages(url, o.media);
  const kind = kindOf(link, o.media);
  const images = mayBeImages && link.found !== "video" ? { images: gallery } : {};
  const video = (rateCheck: RateLimitCheck, siteOnly = false) => {
    const mediaType = mediaTypeOf(settings, o.media);
    const { config } = settings;
    const formatParts = {
      mediaType,
      quality: config.videoQuality,
      container: config.videoContainer,
      audioFormat: config.audioFormat,
    };
    const extras = settings.extrasOf(url);
    const archive = isYouTube(url) || siteOnly ? undefined : settings.archiveFor(url, mediaType);
    return videoJob({
      init: { kind: mediaType, url, folder: settings.folder, format: videoFormatLabel(formatParts) },
      binaryPath: settings.tools.ytdlp,
      options: {
        url,
        format: composeVideoFormat(formatParts),
        outputTemplate: outputTemplateIn(settings.folder, forMedia(extras.fileName, mediaType === "audio")),
        customName: customName(extras.fileName),
        ffmpegPath: settings.tools.ffmpeg,
        denoPath: settings.tools.deno,
        idleMs: settings.idleMs,
        cookiesFromBrowser: extras.cookiesFromBrowser,
        embedMetadata: extras.embedMetadata,
        sponsorCut: extras.sponsorCut,
        forceIpv4: extras.forceIpv4,
        useConfig: extras.useConfig,
        playlist: { maxItems: 1 },
        downloadArchive: archive,
        ...(siteOnly ? { knownSitesOnly: true } : { extractors: galleryVideoExtractors(url) }),
        // A batch is many downloads: each video waits a moment first, as a playlist's do.
        sleep: settings.sleep,
      },
      list: false,
      noun: mediaType === "audio" ? "file" : "video",
      verb: "Run",
      rateCheck,
      cookiesFromBrowser: extras.cookiesFromBrowser,
      count: 1,
    });
  };
  // A page may be a video of a site this extension has no list of: the worker asks yt-dlp before it saves the page.
  const siteVideo = () => {
    const { init, binaryPath, options, list, noun, verb } = video(o.rateCheck, true);
    return { video: { init, binaryPath, options, list, noun, verb } };
  };
  const job = ((): NewJob => {
    if (kind === "gallery") {
      return galleryJob({ init: { kind: "gallery", url, folder: settings.folder }, ...gallery });
    }
    if (kind === "file") {
      return fileJob({
        init: { kind: "file", url, folder: settings.folder },
        titles: { done: "File Downloaded", failed: "Download Failed" },
        politeWaitMs: filePoliteWaitMs(settings.limits),
        // What this link got before files were taken, for one that turns out to be a page.
        page: pageSave(settings),
      });
    }
    if (kind === "video" && link.type === "webpage") return video(o.rateCheck, true);
    if (kind === "webpage") {
      const page = pageSave(settings);
      return {
        ...websiteJob({
          init: { kind: "website", url, folder: page.folder, format: page.format },
          save: page.save,
          linked: page.linked,
          titles: page.titles,
        }),
        ...images,
        ...siteVideo(),
      };
    }
    return { ...video(o.rateCheck), ...images };
  })();
  // The batch's one notification replaces each job's own.
  return { ...job, notify: false, batch: tag };
}

/** The tools the picked links need, in the order Fast Download checks them; `deno` only for a YouTube video. */
export function toolsNeeded(
  links: BatchLink[],
  settings: BatchSettings,
  media: MediaChoice,
): { name: string; path: string; executable: string; optional?: boolean }[] {
  const tools: { name: string; path: string; executable: string }[] = [];
  const types = new Set(links.map((link) => kindOf(link, media)));
  if (types.has("video")) {
    tools.push(
      { name: "yt-dlp", path: settings.tools.ytdlp, executable: "yt-dlp" },
      { name: "ffmpeg", path: settings.tools.ffmpeg, executable: "ffmpeg" },
      { name: "ffprobe", path: settings.tools.ffprobe, executable: "ffprobe" },
    );
    if (links.some((link) => link.type === "video" && isYouTube(link.url))) {
      tools.push({ name: "Deno", path: settings.tools.deno ?? "", executable: "deno" });
    }
  }
  if (types.has("gallery"))
    tools.push({ name: "gallery-dl", path: settings.tools.galleryDl, executable: "gallery-dl" });
  // The Markdown mode reads the page itself; only the HTML modes need monolith.
  if (types.has("webpage") && !isMarkdownMode(settings.config.webpageSaveMode)) {
    tools.push({ name: "monolith", path: settings.tools.monolith, executable: "monolith" });
  }
  return tools;
}

/** What `ensureFreshTools` is asked about once for the whole batch: every tool its links run (Deno with yt-dlp). */
export function freshToolsFor(links: BatchLink[], settings: BatchSettings, media: MediaChoice): string[] {
  const names = toolsNeeded(links, settings, media).map((tool) => tool.executable);
  if (names.includes("yt-dlp") && !names.includes("deno")) names.push("deno");
  return names;
}

/** The folders the picked links are saved to, each checked once: the Markdown folder may not exist yet. */
export function foldersFor(
  links: BatchLink[],
  settings: BatchSettings,
  media: MediaChoice,
): { folder: string; allowNew: boolean }[] {
  const folders = new Map<string, boolean>();
  const markdown = isMarkdownMode(settings.config.webpageSaveMode);
  for (const link of links) {
    const kind = kindOf(link, media);
    // A file link may turn out to be a page, saved where pages go.
    if ((kind === "webpage" || kind === "file") && markdown) {
      if (!folders.has(settings.markdownFolder)) folders.set(settings.markdownFolder, true);
      if (kind === "file") folders.set(settings.folder, folders.get(settings.folder) ?? false);
    } else {
      folders.set(settings.folder, false);
    }
  }
  return [...folders].map(([folder, allowNew]) => ({ folder, allowNew }));
}

/** Why a link was left out, in a few words. */
export const LEFT_OUT = {
  budget: "hourly YouTube limit",
  cooldown: "YouTube cooldown",
  failed: "couldn't start",
} as const;

/** A batch with more links than Limits: Links per Batch allows: none of them is queued. */
export class BatchTooLargeError extends Error {
  constructor(public readonly cap: number) {
    super(batchCapText(cap));
    this.name = "BatchTooLargeError";
  }
}

export type BatchReport = {
  /** Jobs this batch queued (started or waiting: queued, for the person). */
  queued: number;
  /** Links whose download runs, waits or is paused already, by which. */
  already: Record<RivalState, number>;
  leftOut: { url: string; reason: (typeof LEFT_OUT)[keyof typeof LEFT_OUT]; error?: string }[];
  /** The first refusal of the YouTube limits, with its own words (when to try again). */
  refusal?: { title: string; message: string };
};

/**
 * Queue the links one by one, in order. A video reserves one download of the hour first (`reserve`; only YouTube
 * counts): one refused is left out, and after a cooldown every later YouTube video too, without asking again. A
 * queued job's reservation is let go of here (`letGo`): the settle step renews it while the job waits and counts it
 * when the job ends. A job that is not queued gives its reservation back (`giveBack`).
 */
export async function queueBatch(
  links: BatchLink[],
  o: {
    build: (link: BatchLink, rateCheck: RateLimitCheck) => NewJob;
    reserve: (link: BatchLink) => Promise<RateLimitCheck>;
    start: (job: NewJob) => Promise<{ runId: string; dir: string }>;
    giveBack: (reservationId: string | undefined) => Promise<void>;
    letGo: (reservationId: string | undefined) => void;
    /**
     * Limits: Links per Batch (`batchMaxLinks()`). More links than this and nothing is queued (BatchTooLargeError):
     * the view keeps to it, but the cap must hold whatever a view passes.
     */
    cap?: number;
    /** Called before each link: the batch's `open` mark is kept fresh while links are still being queued. */
    onLink?: () => void;
  },
): Promise<BatchReport> {
  if (o.cap !== undefined && links.length > o.cap) throw new BatchTooLargeError(o.cap);
  const report: BatchReport = { queued: 0, already: { running: 0, queued: 0, paused: 0 }, leftOut: [] };
  let cooldown = false;
  const notReserved = { allowed: true, session: "guest" } as RateLimitCheck;
  for (const link of links) {
    o.onLink?.();
    const youtubeVideo = link.type === "video" && isYouTube(link.url);
    if (youtubeVideo && cooldown) {
      report.leftOut.push({ url: link.url, reason: LEFT_OUT.cooldown });
      continue;
    }
    let rateCheck = notReserved;
    if (link.type === "video") {
      try {
        rateCheck = await o.reserve(link);
      } catch (error) {
        report.leftOut.push({ url: link.url, reason: LEFT_OUT.failed, error: messageOf(error) });
        continue;
      }
      if (!rateCheck.allowed) {
        if (rateCheck.reason === "cooldown") cooldown = true;
        report.leftOut.push({ url: link.url, reason: LEFT_OUT[rateCheck.reason] });
        report.refusal ??= { title: rateCheck.title, message: rateCheck.message };
        continue;
      }
    }
    const reservationId = rateCheck.allowed ? rateCheck.reservationId : undefined;
    try {
      await o.start(o.build(link, rateCheck));
      report.queued++;
      o.letGo(reservationId);
    } catch (error) {
      // Nothing of this batch's runs for the link: the hour gets its download back.
      await o.giveBack(reservationId).catch(() => undefined);
      if (error instanceof AlreadyRunningError) report.already[error.state]++;
      else report.leftOut.push({ url: link.url, reason: LEFT_OUT.failed, error: messageOf(error) });
    }
  }
  return report;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The toast at the end: `8 queued`, and what was not, in a few words (`2 left out: hourly YouTube limit · 1 already
 * downloading`). With nothing queued, why, and the YouTube limit's own words when it refused.
 */
export function batchSummary(report: BatchReport): { title: string; message?: string } {
  const parts: string[] = [];
  if (report.leftOut.length > 0) {
    const reasons = [...new Set(report.leftOut.map((left) => left.reason))];
    parts.push(`${report.leftOut.length} left out: ${reasons.join(", ")}`);
  }
  if (report.already.running > 0) parts.push(`${report.already.running} already downloading`);
  if (report.already.queued > 0) parts.push(`${report.already.queued} already in the queue`);
  if (report.already.paused > 0) parts.push(`${report.already.paused} already paused`);
  if (report.queued > 0) {
    return { title: `${report.queued} queued`, message: parts.length > 0 ? parts.join(" · ") : undefined };
  }
  if (report.refusal) parts.push(report.refusal.message);
  else if (report.leftOut.length === 1 && report.leftOut[0].error) parts.push(report.leftOut[0].error);
  return { title: "Nothing Queued", message: parts.length > 0 ? parts.join(" · ") : undefined };
}
