import { SourceType, Video } from "../types.js";
import { ToolId } from "./tools.js";
import { galleryMayHaveVideo, needsJsRuntime } from "./detect.js";
import { isMediaFileUrl } from "./direct-file.js";
import { localCapReason } from "./local-transcript.js";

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
 * Transcript: Transcribe Locally Without Captions is on, on a Mac that can (see `localTranscriptOn`): a video without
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

/** True when the metadata lists a caption track of any kind (a live chat is none). */
export function hasCaptions(video: Pick<Video, "subtitles" | "automatic_captions">): boolean {
  return (
    Object.keys(video.subtitles ?? {}).filter((lang) => lang !== "live_chat").length +
      Object.keys(video.automatic_captions ?? {}).length >
    0
  );
}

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
  if (!hasCaptions(video)) {
    // Transcribed on this Mac from the audio instead, within the cap: the reason names its preference.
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
 * still be transcribed on this Mac (see `LocalTranscriptOption`).
 * A gallery link gains Video and Audio (yt-dlp) next to Image (gallery-dl)
 * only when the probe found one video; otherwise it stays Image only.
 */
export function probedFiletypes(
  source: SourceType,
  probe: LinkProbe | undefined,
  url = "",
  local?: LocalTranscriptOption,
): { options: Filetype[]; unavailable: UnavailableFiletype[] } {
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
export function clampFiletype(source: SourceType, current: Filetype, audioPreferred: boolean, url = ""): Filetype {
  return supportedFiletypes(source, url).includes(current) ? current : defaultFiletype(source, audioPreferred);
}

/** A short, human note explaining what the detected source supports and why. */
export function filetypeGuidance(source: SourceType): string {
  switch (source) {
    case "gallery":
      return "Image gallery — Image downloads every image with gallery-dl. Video and Audio are offered when yt-dlp finds a video at the link.";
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
