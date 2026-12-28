import { SourceType, Video } from "../types.js";
import { ToolId } from "./tools.js";
import { galleryMayHaveVideo, isXProfile, mayHoldImages, needsJsRuntime } from "./detect.js";
import { isMediaFileUrl } from "./direct-file.js";
import { plural } from "./format.js";
import { hasCaptions, localCapReason } from "./local-transcript.js";
import { captionsUnlisted } from "./loom.js";
import { errorSummary } from "./run.js";
import type { PostMedia } from "./post-media.js";

/** What the user wants out of a URL — the Download form's second field. `file`: the link's file as it is. */
export type Filetype = "image" | "video" | "audio" | "transcript" | "website" | "file";

/** Filetype dropdown order (detection decides which are shown and preselects one). */
export const FILETYPES: Filetype[] = ["video", "audio", "image", "transcript", "website", "file"];

/**
 * The Filetype detection preselects for a detected source. `audioPreferred` is the
 * `videoMediaType` preference: a video site defaults to audio when it is set.
 */
export function defaultFiletype(source: SourceType, audioPreferred: boolean): Filetype {
  switch (source) {
    case "gallery":
      return "image";
    case "webpage":
      return "website";
    case "file":
      return "file";
    case "video":
    default:
      return audioPreferred ? "audio" : "video";
  }
}

/**
 * What the link really is, once gallery-dl was asked (`media`, see `readPostMedia`): "gallery" where gallery-dl has
 * something to download, else `detected` (`detectSource`'s answer, which only knows the address). `noVideo`: yt-dlp
 * found no video there; a post that can be photos is then taken for them, even when gallery-dl couldn't say. A link
 * `detectSource` is sure of keeps its source. A "gallery" found this way still offers what `detected` does (see
 * `probedFiletypes`).
 */
export function postSource(
  detected: SourceType,
  url: string,
  media: PostMedia | undefined,
  noVideo: boolean,
): SourceType {
  if (!mayHoldImages(url)) return detected;
  const page = detected === "webpage";
  if (!media) return !page && noVideo ? "gallery" : detected;
  if (media.photos > 0) return "gallery";
  // A video site's video is yt-dlp's, unless it finds none.
  if (page || noVideo) return media.videos > 0 || media.galleries > 0 || media.unread ? "gallery" : detected;
  return detected;
}

/**
 * The same for a download nobody chooses a type for (Fast Download, Download Links): "gallery" only when gallery-dl
 * listed the link's files, and they are what the link is for. An article is saved as the page it is. `siteVideo`: yt-dlp
 * read the link as a video of its own site (see `readSiteVideo`), one the address didn't tell.
 */
export function unattendedSource(
  detected: SourceType,
  url: string,
  media: PostMedia | undefined,
  siteVideo = false,
): SourceType {
  if (media?.article) return detected;
  if (media && mayHoldImages(url) && (media.photos > 0 || (detected === "webpage" && media.videos > 0)))
    return "gallery";
  return detected === "webpage" && siteVideo ? "video" : detected;
}

/** A link the address didn't tell the images of: what `detectSource` said, and what gallery-dl did. */
export type FoundPost = { detected: SourceType; media?: PostMedia };

/** "7 images", "3 images and 1 video", "at least 20 images"; undefined when gallery-dl listed none. */
export function postMediaText(media: PostMedia | undefined): string | undefined {
  if (!media) return undefined;
  const parts = [
    media.photos > 0 ? plural(media.photos, "image") : undefined,
    media.videos > 0 ? plural(media.videos, "video") : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? `${media.more ? "at least " : ""}${parts.join(" and ")}` : undefined;
}

/** What the form says of a link gallery-dl was asked about, for the filetype chosen; undefined when it has nothing to say. */
export function postStatus(post: FoundPost, filetype: Filetype): string | undefined {
  const { detected, media } = post;
  const text = postMediaText(media);
  if (text) {
    const said = `${text.charAt(0).toUpperCase()}${text.slice(1)} at this link.`;
    return filetype === "image"
      ? `${said} Image downloads ${text === "1 image" || text === "1 video" ? "it" : "them all"} with gallery-dl.`
      : `${said} Choose Image under Filetype to download them.`;
  }
  if (media?.galleries) return "This link leads to galleries. Image downloads them with gallery-dl.";
  if (media?.unread)
    return `gallery-dl knows this site but couldn't read this link: ${errorSummary(media.unread, 160)}`;
  return detected === "video" ? "There's no video in this post. If it has images, Image downloads them." : undefined;
}

/** The webpage save modes (the `webpageSaveMode` preference): two monolith ones and Markdown. */
export type WebpageSaveMode = "complete" | "lightweight" | "markdown";

/** True for the save mode that writes the article as Markdown, without monolith. */
export function isMarkdownMode(mode: string | undefined): boolean {
  return mode === "markdown";
}

/** What a save mode is called in the download view and the history. */
export function saveModeLabel(mode: string | undefined): string {
  return isMarkdownMode(mode) ? "Markdown" : mode === "lightweight" ? "Lightweight (no JavaScript)" : "Complete";
}

/** The tool a (source, filetype) selection runs; `extension` for a file the extension downloads itself. */
export function resolveTool(source: SourceType, filetype: Filetype): ToolId | "extension" {
  if (filetype === "file") return "extension";
  if (filetype === "website") return "monolith";
  if (filetype === "image") return source === "gallery" ? "gallery-dl" : "yt-dlp";
  // filetype === "video" || filetype === "audio" || filetype === "transcript"
  return "yt-dlp";
}

/**
 * Per-source capability list: the filetypes that make sense for a detected
 * source, before the form's yt-dlp probe adds or removes any. A gallery link
 * starts on Image only: handing a photo to yt-dlp fails with "No video formats
 * found", so Video and Audio come only once the probe found a video there
 * (see `probedFiletypes`). `website` (monolith) is reserved for
 * unrecognized sites, matching detectSource's webpage fall-through; those also
 * offer Video and Audio, since yt-dlp supports many sites beyond the allowlist.
 */
const SUPPORTED: Record<SourceType, Filetype[]> = {
  video: ["video", "audio", "image", "transcript"],
  gallery: ["image"],
  // File last and never preselected: a page that is a file after all (a download link without an extension).
  webpage: ["video", "audio", "website", "file"],
  // A link straight to a file is that file, preselected. Website last: a link with a file's extension may be a page
  // about the file (a repository's file view, a wiki's file page). A video or audio file may also be tried with
  // yt-dlp (see `url` below).
  file: ["file", "website"],
};

/**
 * The filetypes a detected source supports, in dropdown order. A link straight to a video or audio file (`url`)
 * offers Video and Audio as well.
 */
export function supportedFiletypes(source: SourceType, url = ""): Filetype[] {
  if (source === "file" && isMediaFileUrl(url)) return ["video", "audio", "file", "website"];
  return SUPPORTED[source] ?? FILETYPES;
}

/** What yt-dlp found when the form probed the link: its details, or nothing it can download. */
export type LinkProbe = { kind: "media"; video: Video } | { kind: "no-media" };

/** A filetype the source usually offers but this link can't give, and why. */
export type UnavailableFiletype = { filetype: Filetype; reason: string };

/**
 * Transcript: Transcribe Locally Without Captions is on, on a computer that can (see `localTranscriptOn`): a video without
 * captions still offers Transcript, unless it is longer than `maxSeconds` (undefined: No Limit) or of unknown length.
 */
export type LocalTranscriptOption = { maxSeconds?: number };

/**
 * True when probing the link with yt-dlp tells what's possible: some of the
 * source's filetypes run yt-dlp, or it's a gallery link on a site where
 * yt-dlp can find a video (`url` is needed for that one).
 */
export function probesWithYtdlp(source: SourceType, url = ""): boolean {
  if (source === "gallery") return galleryMayHaveVideo(url);
  // A file that is no video or audio is never asked about: nothing yt-dlp says changes what it is.
  return supportedFiletypes(source, url).some((ft) => resolveTool(source, ft) === "yt-dlp");
}

/** Formats that are a picture, whatever codec the extractor gave them. */
const IMAGE_EXT = /^(?:jpe?g|png|gif|webp|avif|heic|bmp)$/i;

/**
 * One video with a moving picture: what a gallery link must turn out to be
 * before Video is offered for it. An album or carousel (a playlist), a photo,
 * or sound alone stays with gallery-dl.
 */
export function isSingleVideo(video: Video): boolean {
  if (video.playlist_index != null) return false;
  return (video.formats ?? []).some(
    (f) => f.vcodec !== "none" && f.video_ext !== "none" && !IMAGE_EXT.test(f.ext ?? ""),
  );
}

/** True when the metadata lists a caption track of any kind (a live chat's replay is none): see `hasCaptions`. */
export { hasCaptions };

/**
 * What the probed media can't give, by filetype. Only explicit evidence
 * counts: a format list where every format lacks video (or sound), no caption
 * tracks, no thumbnail. A playlist's probe describes only its first entry,
 * and a result without formats (an extractor that lists none) says nothing:
 * neither rules anything out.
 */
function mediaGaps(video: Video, local?: LocalTranscriptOption): Partial<Record<Filetype, string>> {
  const formats = video.formats ?? [];
  if (formats.length === 0 || video.playlist_index != null) return {};
  const gaps: Partial<Record<Filetype, string>> = {};
  if (formats.every((f) => f.vcodec === "none")) gaps.video = "the link has audio only";
  if (formats.every((f) => f.acodec === "none")) gaps.audio = "the video has no sound";
  if (!hasCaptions(video) && !captionsUnlisted(video)) {
    // Transcribed on this computer from the audio instead, within the cap: the reason names its preference.
    const cap = local ? localCapReason(video.duration, local.maxSeconds) : undefined;
    if (!local || cap) gaps.transcript = cap ? `the video has no captions, and ${cap}` : "the video has no captions";
  }
  if (!video.thumbnail && !video.thumbnails?.length) gaps.image = "the video has no thumbnail";
  return gaps;
}

/**
 * The Filetype options for this link, once yt-dlp has probed it: the source's
 * filetypes minus what the link can't give, plus what the probe proved it can
 * (a webpage with a video with captions also offers Image and Transcript). A
 * page with no media can still be saved as a webpage, whatever the site.
 * Without a probe, or if nothing would be left, the source's own list stands. `local`: a video without captions may
 * still be transcribed on this computer (see `LocalTranscriptOption`).
 * A gallery link gains Video and Audio (yt-dlp) next to Image (gallery-dl)
 * only when the probe found one video; otherwise it stays Image only.
 * `post`: the link became a gallery only once gallery-dl was asked (see `postSource`). It keeps what it offered before,
 * and its Image is gallery-dl's in place of a video's thumbnail.
 */
export function probedFiletypes(
  source: SourceType,
  probe: LinkProbe | undefined,
  url = "",
  local?: LocalTranscriptOption,
  post?: FoundPost,
): { options: Filetype[]; unavailable: UnavailableFiletype[] } {
  if (post && source === "gallery" && post.detected !== "gallery") {
    const own = probedFiletypes(post.detected, probe, url, local);
    // A video site's post is never worth saving as a page when its images can be downloaded.
    const kept = own.options.filter((ft) => !(ft === "website" && post.detected === "video"));
    return {
      options: FILETYPES.filter((ft) => ft === "image" || kept.includes(ft)),
      unavailable: own.unavailable.filter((u) => u.filetype !== "image"),
    };
  }
  const base = supportedFiletypes(source, url);
  const keep = { options: base, unavailable: [] };
  if (!probe) return keep;
  if (source === "file") {
    // A media file stays the file it is: only Video and Audio depend on what yt-dlp found.
    if (!probesWithYtdlp(source, url)) return keep;
    const gaps = probe.kind === "media" ? mediaGaps(probe.video, local) : {};
    const unavailable: UnavailableFiletype[] = [];
    const options = base.filter((ft) => {
      if (resolveTool(source, ft) !== "yt-dlp") return true;
      const reason = probe.kind === "no-media" ? "yt-dlp finds no video or audio in this file" : gaps[ft];
      if (reason) unavailable.push({ filetype: ft, reason });
      return !reason;
    });
    return { options, unavailable };
  }
  if (source === "gallery") {
    // An album, a photo or no media leaves Image alone (never Website).
    if (probe.kind !== "media" || !isSingleVideo(probe.video)) return keep;
  } else if (!probesWithYtdlp(source)) {
    return keep;
  }
  const usesYtdlp = (ft: Filetype) => resolveTool(source, ft) === "yt-dlp";
  const unavailable: UnavailableFiletype[] = [];
  let candidates: Filetype[];
  if (probe.kind === "no-media") {
    for (const ft of base.filter(usesYtdlp)) {
      unavailable.push({ filetype: ft, reason: "yt-dlp finds no video or audio on this page" });
    }
    candidates = [...base.filter((ft) => !usesYtdlp(ft)), "website"];
  } else {
    const gaps = mediaGaps(probe.video, local);
    candidates = FILETYPES.filter((ft) => base.includes(ft) || usesYtdlp(ft)).filter((ft) => {
      // Only yt-dlp's filetypes depend on what it found: a gallery's Image is gallery-dl's.
      const reason = usesYtdlp(ft) ? gaps[ft] : undefined;
      if (!reason) return true;
      if (base.includes(ft)) unavailable.push({ filetype: ft, reason });
      return false;
    });
  }
  const options = FILETYPES.filter((ft) => candidates.includes(ft));
  return options.length > 0 ? { options, unavailable } : { options: base, unavailable: [] };
}

/**
 * The filetype to preselect for the link's options: a gallery link with a video starts on Video (or Audio). A link
 * gallery-dl was asked about (`post`) starts on Image when it holds images, which also saves the videos next to them;
 * on Video when it holds only a video yt-dlp can read (`videoFound`); and as before for an article, a link to other
 * galleries and one gallery-dl couldn't read. `siteVideo`: the page is a video of its own site (see `isSiteVideo`), so
 * it starts on that rather than on Website.
 */
export function probedDefaultFiletype(
  source: SourceType,
  options: Filetype[],
  audioPreferred: boolean,
  post?: FoundPost & { videoFound: boolean },
  siteVideo = false,
): Filetype {
  // Sound alone (a Bandcamp track) has no Video to start on.
  const media = defaultFiletype("video", audioPreferred || !options.includes("video"));
  if (post && source === "gallery" && post.detected !== "gallery") {
    const { detected, media: held, videoFound } = post;
    if (detected === "webpage" && (!held || held.article || held.photos + held.videos === 0))
      return siteVideo && !held?.article ? media : "website";
    return held?.photos === 0 && videoFound ? media : "image";
  }
  if (source === "webpage" && siteVideo) return media;
  if (source === "gallery" && options.includes("video")) return defaultFiletype("video", audioPreferred);
  return defaultFiletype(source, audioPreferred);
}

/** The filetype to show: the user's pick when the link offers it, else the source default, else the first option. */
export function chooseFiletype(options: Filetype[], picked: Filetype | undefined, fallback: Filetype): Filetype {
  if (picked && options.includes(picked)) return picked;
  return options.includes(fallback) ? fallback : (options[0] ?? fallback);
}

/**
 * Keep `current` when the source supports it; otherwise fall back to the
 * source's sensible default. Used when the URL changes under a filetype the
 * user previously picked (e.g. they had Video selected, then pasted Pinterest).
 */
export function clampFiletype(source: SourceType, current: Filetype, audioPreferred: boolean, url = ""): Filetype {
  return supportedFiletypes(source, url).includes(current) ? current : defaultFiletype(source, audioPreferred);
}

/** A short, human note explaining what the detected source supports and why. */
export function filetypeGuidance(source: SourceType, url = ""): string {
  switch (source) {
    case "gallery":
      if (isXProfile(url)) {
        return "A whole X profile. X shows it only to someone signed in, so Image reads it with the login set under Cookies from Browser, up to Limits: Gallery Files per Run at a time.";
      }
      return "Under Image, use Gallery Media to download all files, just images or just videos. Choose Pick Items to select individual files.";
    case "webpage":
      return "Not a known media site — it will be saved as a webpage with monolith. If it hosts a video, choose Video or Audio to try yt-dlp. If the link is a file, choose File.";
    case "file":
      return "A link straight to a file — File downloads it as it is, and can pause and go on where it stopped. For a video or audio file, Video and Audio try yt-dlp.";
    case "video":
    default:
      return "Video site — choose Video, Audio, Transcript, or the thumbnail Image.";
  }
}

/**
 * Every executable that must exist for a (source, filetype) selection. Deno is
 * required only for YouTube (see `needsJsRuntime`); elsewhere it's optional,
 * so a missing Deno doesn't block Vimeo, Twitch and the like. `webpageMode` is
 * the chosen save mode when the filetype is a website.
 */
export function requiredTools(source: SourceType, filetype: Filetype, url = "", webpageMode = ""): string[] {
  const tool = resolveTool(source, filetype);
  // The extension downloads a file itself.
  if (tool === "extension") return [];
  // The Markdown save mode reads the page itself; only the HTML modes run monolith.
  if (tool === "monolith") return isMarkdownMode(webpageMode) ? [] : ["monolith"];
  if (tool === "gallery-dl") return ["gallery-dl"];
  // tool === "yt-dlp". Transcripts skip ffprobe but still need YouTube's
  // extractor to work, so Deno too; a thumbnail is found without it (and uses
  // Deno when it's there).
  const deno = needsJsRuntime(url) ? ["deno"] : [];
  if (filetype === "image") return ["yt-dlp", "ffmpeg"];
  if (filetype === "transcript") return ["yt-dlp", "ffmpeg", ...deno];
  return ["yt-dlp", "ffmpeg", "ffprobe", ...deno];
}

/**
 * The source's other filetypes whose tools are all installed — what the
 * Installer can offer instead of installing the missing tool (e.g. an unknown
 * site defaults to Website, but with no monolith, Video may still work).
 */
export function installedAlternatives(
  source: SourceType,
  current: Filetype,
  url: string,
  isInstalled: (tool: string) => boolean,
): Filetype[] {
  return supportedFiletypes(source, url).filter(
    (ft) => ft !== current && requiredTools(source, ft, url).every((tool) => isInstalled(tool)),
  );
}
