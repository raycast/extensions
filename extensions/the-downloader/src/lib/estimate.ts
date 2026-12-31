import { Format, Video } from "../types.js";
import { withAudioLanguage } from "./audio-language.js";
import { formatBytes } from "./format.js";
import { videoCodecs, videoFormatSelector } from "./video-format.js";

// What each Quality choice will actually fetch, estimated from the formats yt-dlp
// listed for the URL, by reading the selector the download itself would use.

export type QualityValue = "best" | "1080" | "720" | "480" | "smallest";

export const QUALITY_VALUES: QualityValue[] = ["best", "1080", "720", "480", "smallest"];

const QUALITY_TITLES: Record<QualityValue, string> = {
  best: "Best Available",
  "1080": "1080p",
  "720": "720p",
  "480": "480p",
  smallest: "Smallest File",
};

export type Estimate = {
  /** What the video stream that would be picked is called by: its shorter side (`resolutionOf`). */
  height?: number;
  /** Total bytes of every stream that would be downloaded; undefined when any size is unknown. */
  bytes?: number;
};

const hasVideo = (f: Format) => Boolean(f.vcodec) && f.vcodec !== "none";

/** A stream's shorter side, by which sites name a quality: 720 for 1280x720 and for a vertical 720x1280. */
export function resolutionOf(f: Format): number | undefined {
  const [, width, height] = /^(\d+)x(\d+)$/.exec(f.resolution ?? "") ?? [];
  const sides = [f.width || Number(width), f.height || Number(height)].filter((side) => side > 0);
  return sides.length === 2 || f.height ? Math.min(...sides) : undefined;
}

function sizeOf(f: Format, duration: number): number | undefined {
  const exact = f.filesize ?? f.filesize_approx;
  if (exact) return exact;
  // Bitrate (kbit/s) times duration is what yt-dlp itself uses for filesize_approx.
  return f.tbr && duration > 0 ? (f.tbr * 1000 * duration) / 8 : undefined;
}

const FILTER = /\[(\w+)(!?)(\*=|\^=|~=|<=|=|<|>)(\??)('[^']*'|[^\]]*)\]/g;

/** One filter of a selector, as yt-dlp reads it: a value the format doesn't have passes only with `?`. */
function passes(f: Format, [, key, not, operator, orMissing, wanted]: RegExpMatchArray): boolean {
  const ratio = f.width && f.height ? Math.round((f.width / f.height) * 100) / 100 : undefined;
  const value = key === "aspect_ratio" ? ratio : f[key as keyof Format];
  if (value === undefined || value === null) return orMissing === "?";
  const text = String(value);
  const checks: Record<string, () => boolean> = {
    "*=": () => text.includes(wanted),
    "^=": () => text.startsWith(wanted),
    "~=": () => new RegExp(wanted.slice(1, -1)).test(text),
    "=": () => text === wanted,
    "<=": () => Number(value) <= Number(wanted),
    "<": () => Number(value) < Number(wanted),
    ">": () => Number(value) > Number(wanted),
  };
  return checks[operator]() !== (not === "!");
}

/**
 * The formats yt-dlp takes for `selector`, one of `videoFormatSelector`: the first alternative it has every stream of.
 * yt-dlp lists formats worst first, so `best` is the last match and `worst` the first. A codec that isn't known counts
 * as one that is there, and `best` takes a stream without sound where the site has nothing else (Imgur).
 */
function applySelector(formats: Format[], selector: string): Format[] | undefined {
  const video = (f: Format) => f.vcodec !== "none";
  const audio = (f: Format) => f.acodec !== "none";
  const half = formats.every((f) => video(f) && !audio(f)) || formats.every((f) => audio(f) && !video(f));
  const stream = (part: string): Format | undefined => {
    const [, stem, kind] = /^(best|worst)(video|audio)?/.exec(part) ?? [];
    const filters = [...part.matchAll(FILTER)];
    const kept = formats.filter((f) => filters.every((filter) => passes(f, filter)));
    const matches = kept.filter((f) => video(f) === (kind !== "audio") && audio(f) === (kind !== "video"));
    const found = matches.length === 0 && !kind && half ? kept : matches;
    return stem === "worst" ? found[0] : found.at(-1);
  };
  for (const alternative of selector.split("/")) {
    const streams = alternative.split("+").map(stream);
    if (streams.every((f): f is Format => f !== undefined)) return streams;
  }
  return undefined;
}

/** The formats a download of this quality would take, or undefined when nothing matches. */
export function selectFormats(
  video: Video,
  quality: QualityValue,
  container: string,
  codec?: string,
  language?: string,
): Format[] | undefined {
  const selector = videoFormatSelector(quality, container, codec);
  return applySelector(video.formats ?? [], language ? withAudioLanguage(selector, language) : selector);
}

/**
 * What a preferred codec adds to the file name (` [AV1]`), so the download isn't skipped as the one already saved in
 * another codec. Nothing when Auto fetches the same formats (the codec is Auto's own choice, or the site doesn't have
 * it): that is the same file. Without the formats it can't be told which codec comes: ` [Prefer AV1]`.
 */
export function codecSuffix(
  video: Video | undefined,
  quality: QualityValue,
  container: string,
  codec: string,
  language?: string,
): string {
  const preferred = videoCodecs(container).find(({ value }) => value === codec);
  if (!preferred) return "";
  const name = preferred.title.replace(/ \(.*\)$/, "");
  const selected = video && selectFormats(video, quality, container, codec, language);
  if (!video || !selected) return ` [Prefer ${name}]`;
  const ids = (formats: Format[] | undefined) => formats?.map((format) => format.format_id).join("+");
  return ids(selected) === ids(selectFormats(video, quality, container, undefined, language)) ? "" : ` [${name}]`;
}

export function estimateQuality(
  video: Video,
  quality: QualityValue,
  container: string,
  codec?: string,
  language?: string,
): Estimate {
  const selected = selectFormats(video, quality, container, codec, language);
  if (!selected) return {};
  const heights = selected.map(resolutionOf).filter((h): h is number => h !== undefined);
  const sizes = selected.map((f) => sizeOf(f, video.duration));
  return {
    height: heights.length > 0 ? Math.max(...heights) : undefined,
    bytes: sizes.every((s): s is number => s !== undefined) ? sizes.reduce((a, b) => a + b, 0) : undefined,
  };
}

/**
 * Dropdown title for a quality choice, e.g. `1080p · ≈ 52.1 MB`, `1080p · 720p max · ≈ 40.2 MB`, or `480p · 720p min`
 * where the site has nothing smaller.
 */
export function qualityTitle(quality: QualityValue, estimate?: Estimate): string {
  const parts = [QUALITY_TITLES[quality]];
  if (estimate?.height) {
    const cap = Number(quality);
    if (Number.isNaN(cap)) parts.push(`${estimate.height}p`);
    else if (estimate.height < cap) parts.push(`${estimate.height}p max`);
    else if (estimate.height > cap) parts.push(`${estimate.height}p min`);
  }
  if (estimate?.bytes) parts.push(`≈ ${formatBytes(estimate.bytes)}`);
  return parts.join(" · ");
}

/** The largest video stream the site offers (`resolutionOf`), for the form header. */
export function maxHeight(video: Video): number | undefined {
  const heights = (video.formats ?? []).filter(hasVideo).map(resolutionOf);
  const known = heights.filter((h): h is number => h !== undefined);
  return known.length > 0 ? Math.max(...known) : undefined;
}
