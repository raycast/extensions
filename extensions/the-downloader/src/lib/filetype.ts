import { SourceType, Video } from "../types.js";
import { ToolId } from "./tools.js";
import { galleryMayHaveVideo, needsJsRuntime } from "./detect.js";

/** What the user wants out of a URL — the Download form's second field. */
export type Filetype = "image" | "video" | "audio" | "transcript" | "website";

/** Filetype dropdown order (all five are always shown; detection only preselects). */
export const FILETYPES: Filetype[] = ["video", "audio", "image", "transcript", "website"];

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
    case "video":
    default:
      return audioPreferred ? "audio" : "video";
  }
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

/** The tool a (source, filetype) selection runs. */
export function resolveTool(source: SourceType, filetype: Filetype): ToolId {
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
  webpage: ["video", "audio", "website"],
};

/** The filetypes a detected source supports, in dropdown order. */
export function supportedFiletypes(source: SourceType): Filetype[] {
  return SUPPORTED[source] ?? FILETYPES;
}

/** What yt-dlp found when the form probed the link: its details, or nothing it can download. */
export type LinkProbe = { kind: "media"; video: Video } | { kind: "no-media" };

/** A filetype the source usually offers but this link can't give, and why. */
export type UnavailableFiletype = { filetype: Filetype; reason: string };

/**
 * True when probing the link with yt-dlp tells what's possible: some of the
 * source's filetypes run yt-dlp, or it's a gallery link on a site where
 * yt-dlp can find a video (`url` is needed for that one).
 */
export function probesWithYtdlp(source: SourceType, url = ""): boolean {
  if (source === "gallery") return galleryMayHaveVideo(url);
  return supportedFiletypes(source).some((ft) => resolveTool(source, ft) === "yt-dlp");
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

/**
 * What the probed media can't give, by filetype. Only explicit evidence
 * counts: a format list where every format lacks video (or sound), no caption
 * tracks, no thumbnail. A playlist's probe describes only its first entry,
 * and a result without formats (an extractor that lists none) says nothing:
 * neither rules anything out.
 */
function mediaGaps(video: Video): Partial<Record<Filetype, string>> {
  const formats = video.formats ?? [];
  if (formats.length === 0 || video.playlist_index != null) return {};
  const gaps: Partial<Record<Filetype, string>> = {};
  if (formats.every((f) => f.vcodec === "none")) gaps.video = "the link has audio only";
  if (formats.every((f) => f.acodec === "none")) gaps.audio = "the video has no sound";
  const captions =
    Object.keys(video.subtitles ?? {}).filter((lang) => lang !== "live_chat").length +
    Object.keys(video.automatic_captions ?? {}).length;
  if (captions === 0) gaps.transcript = "the video has no captions";
  if (!video.thumbnail && !video.thumbnails?.length) gaps.image = "the video has no thumbnail";
  return gaps;
}

/**
 * The Filetype options for this link, once yt-dlp has probed it: the source's
 * filetypes minus what the link can't give, plus what the probe proved it can
 * (a webpage with a video with captions also offers Image and Transcript). A
 * page with no media can still be saved as a webpage, whatever the site.
 * Without a probe, or if nothing would be left, the source's own list stands.
 * A gallery link gains Video and Audio (yt-dlp) next to Image (gallery-dl)
 * only when the probe found one video; otherwise it stays Image only.
 */
export function probedFiletypes(
  source: SourceType,
  probe: LinkProbe | undefined,
): { options: Filetype[]; unavailable: UnavailableFiletype[] } {
  const base = supportedFiletypes(source);
  const keep = { options: base, unavailable: [] };
  if (!probe) return keep;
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
    const gaps = mediaGaps(probe.video);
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

/** The filetype to preselect for the link's options: a gallery link with a video starts on Video (or Audio). */
export function probedDefaultFiletype(source: SourceType, options: Filetype[], audioPreferred: boolean): Filetype {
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
export function clampFiletype(source: SourceType, current: Filetype, audioPreferred: boolean): Filetype {
  return supportedFiletypes(source).includes(current) ? current : defaultFiletype(source, audioPreferred);
}

/** A short, human note explaining what the detected source supports and why. */
export function filetypeGuidance(source: SourceType): string {
  switch (source) {
    case "gallery":
      return "Image gallery — Image downloads every image with gallery-dl. Video and Audio are offered when yt-dlp finds a video at the link.";
    case "webpage":
      return "Not a known media site — it will be saved as a webpage with monolith. If it hosts a video, choose Video or Audio to try yt-dlp.";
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
  return supportedFiletypes(source).filter(
    (ft) => ft !== current && requiredTools(source, ft, url).every((tool) => isInstalled(tool)),
  );
}
