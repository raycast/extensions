import { basename, dirname, join } from "node:path";
import { replaceWithOutput } from "../dev/replace";
import { FileKitError } from "../errors";
import type { ConflictHandlers, CreateResult } from "../filesystem/create";
import { extensionOf, splitName } from "../filesystem/names";
import { produceViaTemp } from "../filesystem/transfer";
import { runJxa } from "../native/jxa";
import { runFile } from "../shell/run";
import { compactDuration, type Crop, cropToAspect, medianCutPalette, type PaletteColor } from "./math";
import {
  CONTACT_SHEET,
  EXPORT_PRESET,
  EXTRACT_ARTWORK,
  FRAMES,
  IMAGE_META,
  MEDIA_INFO,
  PIXELS,
  REMOVE_AUDIO,
  REMOVE_GPS,
  TRIM,
  WATERMARK_IMAGE,
} from "./scripts";

export const SIPS = "/usr/bin/sips";
export const AFCONVERT = "/usr/bin/afconvert";

/** Containers AVFoundation reads and writes without extra tools. */
export const VIDEO_EXTENSIONS = new Set(["mov", "mp4", "m4v"]);
export const AUDIO_EXTENSIONS = new Set(["m4a", "mp3", "wav", "aif", "aiff", "aifc", "caf", "aac", "flac"]);
/** Images sips can edit in place of format. */
export const EDITABLE_IMAGES = new Set(["png", "jpg", "jpeg", "heic", "heif", "tif", "tiff", "gif", "bmp"]);

export const isVideo = (p: string) => VIDEO_EXTENSIONS.has(extensionOf(basename(p)));
/** Containers ffmpeg reads (when it's installed), beyond what macOS handles itself. */
export const FFMPEG_VIDEO_EXTENSIONS = new Set([
  ...VIDEO_EXTENSIONS,
  ...["mkv", "avi", "webm", "wmv", "flv", "mpg", "mpeg", "3gp", "ts", "mts", "m2ts"],
]);
export const FFMPEG_AUDIO_EXTENSIONS = new Set([...AUDIO_EXTENSIONS, "ogg", "oga", "opus", "wma", "amr"]);
/** Audio formats whose tags ffmpeg can rewrite without re-encoding. */
export const TAGGABLE_AUDIO = new Set(["mp3", "m4a", "aac", "flac", "wav", "aiff", "aif"]);
export const isAnyVideo = (p: string) => FFMPEG_VIDEO_EXTENSIONS.has(extensionOf(basename(p)));
export const isAnyAudio = (p: string) => FFMPEG_AUDIO_EXTENSIONS.has(extensionOf(basename(p)));
export const isAudio = (p: string) => AUDIO_EXTENSIONS.has(extensionOf(basename(p)));
export const isEditableImage = (p: string) => EDITABLE_IMAGES.has(extensionOf(basename(p)));

export interface MediaContext {
  handlers: ConflictHandlers;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

const jxa = (ctx: Partial<MediaContext>) => ({ signal: ctx.signal, onProgress: ctx.onProgress });
const base = (p: string) => splitName(basename(p)).base;
const ext = (p: string) => extensionOf(basename(p));

/** "photo.jpg" + " (rotated)" → "photo (rotated).jpg"; a different extension can be given. */
export function mediaName(path: string, suffix: string, extension = ext(path)): string {
  return `${base(path)}${suffix}${extension ? `.${extension}` : ""}`;
}

function viaSips(path: string, suffix: string, args: string[], ctx: MediaContext, extension?: string) {
  return produceViaTemp(
    dirname(path),
    mediaName(path, suffix, extension),
    async (temp) => {
      await runFile(SIPS, [...args, path, "--out", temp], { timeoutMs: 120_000, signal: ctx.signal });
    },
    ctx.handlers,
  );
}

// MARK: Images

export async function imageSize(path: string): Promise<{ width: number; height: number }> {
  const { stdout } = await runFile(SIPS, ["-g", "pixelWidth", "-g", "pixelHeight", path]);
  const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
  const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
  if (!width || !height) throw new FileKitError("not-supported", `${basename(path)} isn't a readable image`);
  return { width, height };
}

export async function rotateImage(path: string, degrees: 90 | 180 | 270, ctx: MediaContext) {
  return viaSips(path, " (rotated)", ["-r", String(degrees)], ctx);
}

export async function flipImage(path: string, direction: "horizontal" | "vertical", ctx: MediaContext) {
  return viaSips(path, " (flipped)", ["-f", direction], ctx);
}

export async function cropImage(path: string, crop: Crop, ctx: MediaContext, suffix = " (cropped)") {
  if (crop.width < 1 || crop.height < 1) throw new FileKitError("not-supported", "The crop is empty");
  return viaSips(
    path,
    suffix,
    ["-c", String(crop.height), String(crop.width), "--cropOffset", String(crop.y), String(crop.x)],
    ctx,
  );
}

/** The largest centered crop with the ratio, e.g. 1:1 for a square or 16:9. */
export async function cropToRatio(path: string, rw: number, rh: number, ctx: MediaContext) {
  const { width, height } = await imageSize(path);
  return cropImage(path, cropToAspect(width, height, rw, rh), ctx, ` (${rw}x${rh})`);
}

/** Adds a border of `px` pixels on every side. */
export async function addBorder(path: string, px: number, color: string, ctx: MediaContext) {
  const { width, height } = await imageSize(path);
  const hex = color.replace("#", "").toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(hex)) throw new FileKitError("not-supported", "Use a color like #FFFFFF");
  return viaSips(path, " (border)", ["-p", String(height + 2 * px), String(width + 2 * px), "--padColor", hex], ctx);
}

/** A small copy whose longest side is `size` pixels, as JPEG (or PNG for images with transparency). */
export async function thumbnail(path: string, size: number, ctx: MediaContext, format: "jpeg" | "png" = "jpeg") {
  return viaSips(
    path,
    ` (${size}px)`,
    ["-Z", String(size), "-s", "format", format],
    ctx,
    format === "jpeg" ? "jpg" : "png",
  );
}

export interface ImageMeta {
  path: string;
  error?: string;
  width?: number;
  height?: number;
  dpi?: number;
  colorModel?: string;
  profile?: string;
  orientation?: number;
  make?: string;
  model?: string;
  software?: string;
  lens?: string;
  taken?: string;
  exposure?: number;
  fNumber?: number;
  iso?: number;
  focalLength?: number;
  latitude?: number;
  longitude?: number;
  altitude?: number;
  groups?: string[];
}

export function imageMetadata(paths: string[]): Promise<ImageMeta[]> {
  return runJxa<ImageMeta[]>(IMAGE_META, { paths }, { timeoutMs: 60_000 });
}

/** A copy without location data; pixels and the rest of the metadata are copied as they are. */
export async function removeLocation(path: string, ctx: MediaContext) {
  return produceViaTemp(
    dirname(path),
    mediaName(path, " (no location)"),
    async (temp) => {
      await runJxa(REMOVE_GPS, { input: path, output: temp }, jxa(ctx));
    },
    ctx.handlers,
  );
}

export interface ContactSheetOptions {
  columns?: number;
  cell?: number;
  gap?: number;
  labels?: boolean;
  background?: string;
}

export async function contactSheet(images: string[], ctx: MediaContext, options: ContactSheetOptions = {}) {
  if (images.length === 0) throw new FileKitError("not-supported", "Select images");
  const columns = options.columns ?? Math.ceil(Math.sqrt(images.length));
  return produceViaTemp(
    dirname(images[0]),
    "Contact Sheet.png",
    async (temp) => {
      await runJxa(
        CONTACT_SHEET,
        {
          images,
          output: temp,
          columns,
          cell: options.cell ?? 320,
          gap: options.gap ?? 24,
          labels: options.labels ?? true,
          background: options.background ?? "#FFFFFF",
        },
        jxa(ctx),
      );
    },
    ctx.handlers,
  );
}

export type WatermarkPosition = "center" | "bottom-right" | "bottom-left" | "top-right" | "top-left";

export interface ImageWatermark {
  text: string;
  /** Text height as a share of the shorter side. */
  size?: number;
  opacity?: number;
  position?: WatermarkPosition;
  color?: string;
}

/** A copy with text drawn on it. JPEG and PNG keep their format; others become PNG. */
export async function watermarkImage(path: string, mark: ImageWatermark, quality: number, ctx: MediaContext) {
  if (!mark.text.trim()) throw new FileKitError("not-supported", "Enter the watermark text");
  const e = ext(path);
  const format = e === "jpg" || e === "jpeg" ? "jpeg" : "png";
  return produceViaTemp(
    dirname(path),
    mediaName(path, " (watermarked)", format === "jpeg" ? e : "png"),
    async (temp) => {
      await runJxa(
        WATERMARK_IMAGE,
        {
          input: path,
          output: temp,
          format,
          quality: quality / 100,
          text: mark.text,
          size: mark.size ?? 0.05,
          opacity: mark.opacity ?? 0.6,
          position: mark.position ?? "bottom-right",
          color: mark.color ?? "#FFFFFF",
        },
        jxa(ctx),
      );
    },
    ctx.handlers,
  );
}

export async function imagePalette(path: string, count = 6): Promise<PaletteColor[]> {
  const pixels = await runJxa<number[]>(PIXELS, { path, size: 64 });
  return medianCutPalette(pixels, count);
}

// MARK: Video and audio

export interface TrackInfo {
  type: string;
  codec: string;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
}

export interface MediaInfo {
  duration: number;
  tracks: TrackInfo[];
  metadata: Record<string, string>;
  artwork: "" | "png" | "jpg";
}

const CODEC_NAMES: Record<string, string> = {
  avc1: "H.264",
  hvc1: "HEVC",
  hev1: "HEVC",
  ap4h: "ProRes 4444",
  apcn: "ProRes 422",
  apch: "ProRes 422 HQ",
  aac: "AAC",
  ".mp3": "MP3",
  lpcm: "PCM",
  alac: "Apple Lossless",
  flac: "FLAC",
  "ac-3": "AC-3",
  "ec-3": "E-AC-3",
  opus: "Opus",
};

export function codecName(fourcc: string): string {
  return CODEC_NAMES[fourcc] ?? fourcc;
}

export function mediaInfo(path: string): Promise<MediaInfo> {
  return runJxa<MediaInfo>(MEDIA_INFO, { path }, { timeoutMs: 60_000 });
}

function outputType(path: string): { fileType: string; extension: string; audioOnly: boolean } {
  if (isVideo(path)) return { fileType: ext(path), extension: ext(path), audioOnly: false };
  if (isAudio(path)) return { fileType: "m4a", extension: "m4a", audioOnly: true };
  throw new FileKitError("not-supported", `${basename(path)} isn't a video or audio file macOS can edit`);
}

/** Cuts start…end (seconds). Video isn't re-encoded; audio becomes AAC (.m4a). */
export async function trimMedia(path: string, start: number, end: number, ctx: MediaContext) {
  const t = outputType(path);
  if (!(end > start)) throw new FileKitError("not-supported", "The end must be after the start");
  return produceViaTemp(
    dirname(path),
    mediaName(path, ` (${compactDuration(start)}-${compactDuration(end)})`, t.extension),
    async (temp) => {
      await runJxa(TRIM, { input: path, outputs: [{ path: temp, start, end }], ...t }, jxa(ctx));
    },
    ctx.handlers,
  );
}

/** Splits into pieces (a new "<name> (split)" folder), one file per [start, end]. */
export async function splitMedia(path: string, ranges: [number, number][], ctx: MediaContext) {
  const t = outputType(path);
  if (ranges.length === 0) throw new FileKitError("not-supported", "Nothing to split");
  const digits = String(ranges.length).length;
  return produceViaTemp(
    dirname(path),
    `${base(path)} (split)`,
    async (folder) => {
      await runJxa(
        TRIM,
        {
          input: path,
          outputs: ranges.map(([start, end], i) => ({
            path: join(folder, `${base(path)} ${String(i + 1).padStart(digits, "0")}.${t.extension}`),
            start,
            end,
          })),
          ...t,
        },
        jxa(ctx),
      );
    },
    ctx.handlers,
    true,
  );
}

export const VIDEO_PRESETS: { id: string; label: string; suffix: string }[] = [
  { id: "AVAssetExportPreset640x480", label: "Small (480p)", suffix: " (480p)" },
  { id: "AVAssetExportPreset960x540", label: "Medium (540p)", suffix: " (540p)" },
  { id: "AVAssetExportPreset1280x720", label: "HD (720p)", suffix: " (720p)" },
  { id: "AVAssetExportPreset1920x1080", label: "Full HD (1080p)", suffix: " (1080p)" },
  { id: "AVAssetExportPresetHEVC1920x1080", label: "Full HD, HEVC (smaller)", suffix: " (1080p HEVC)" },
  { id: "AVAssetExportPresetHEVC3840x2160", label: "4K, HEVC", suffix: " (4K HEVC)" },
];

/** Re-encodes a video with one of the presets above (compress and/or change resolution). */
export async function compressVideo(path: string, preset: string, ctx: MediaContext) {
  const p = VIDEO_PRESETS.find((x) => x.id === preset);
  if (!p) throw new FileKitError("not-supported", "Unknown quality");
  if (!isVideo(path)) throw new FileKitError("not-supported", `${basename(path)} isn't a video macOS can re-encode`);
  const extension = ext(path) === "m4v" ? "m4v" : "mp4";
  return produceViaTemp(
    dirname(path),
    mediaName(path, p.suffix, extension),
    async (temp) => {
      await runJxa(EXPORT_PRESET, { input: path, output: temp, preset, fileType: extension }, jxa(ctx));
    },
    ctx.handlers,
  );
}

export async function removeAudioTrack(path: string, ctx: MediaContext) {
  if (!isVideo(path)) throw new FileKitError("not-supported", `${basename(path)} isn't a video`);
  return produceViaTemp(
    dirname(path),
    mediaName(path, " (no audio)"),
    async (temp) => {
      await runJxa(REMOVE_AUDIO, { input: path, output: temp, fileType: ext(path) }, jxa(ctx));
    },
    ctx.handlers,
  );
}

/** Still frames at the given times, in a new "<name> frames" folder (or one file for a single time). */
export async function extractFrames(
  path: string,
  times: number[],
  ctx: MediaContext,
  options: { format?: "png" | "jpeg"; quality?: number; maxSize?: number } = {},
): Promise<CreateResult> {
  if (times.length === 0) throw new FileKitError("not-supported", "No frames to extract");
  const format = options.format ?? "png";
  const payload = (outDir: string, baseName: string) => ({
    input: path,
    times,
    outDir,
    baseName,
    format,
    quality: (options.quality ?? 85) / 100,
    maxSize: options.maxSize ?? 0,
  });
  if (times.length === 1) {
    const extension = format === "jpeg" ? "jpg" : "png";
    return produceViaTemp(
      dirname(path),
      mediaName(path, ` (${compactDuration(times[0])})`, extension),
      async (temp) => {
        // FRAMES writes "<baseName>.<ext>" into outDir; aim it at the temp path.
        const t = splitName(basename(temp));
        await runJxa(FRAMES, payload(dirname(temp), t.base), jxa(ctx));
      },
      ctx.handlers,
    );
  }
  return produceViaTemp(
    dirname(path),
    `${base(path)} frames`,
    async (folder) => {
      await runJxa(FRAMES, payload(folder, base(path)), jxa(ctx));
    },
    ctx.handlers,
    true,
  );
}

export async function extractArtwork(path: string, ctx: MediaContext) {
  const info = await mediaInfo(path);
  if (!info.artwork) throw new FileKitError("not-supported", `${basename(path)} has no artwork`);
  return produceViaTemp(
    dirname(path),
    mediaName(path, " (artwork)", info.artwork),
    async (temp) => {
      await runJxa(EXTRACT_ARTWORK, { input: path, output: temp }, jxa(ctx));
    },
    ctx.handlers,
  );
}

/** Re-encodes audio as AAC at the given bit rate (kbps). */
export async function audioBitrate(path: string, kbps: number, ctx: MediaContext) {
  if (!isAudio(path) && !isVideo(path)) throw new FileKitError("not-supported", `${basename(path)} isn't audio`);
  return produceViaTemp(
    dirname(path),
    mediaName(path, ` (${kbps} kbps)`, "m4a"),
    async (temp) => {
      await runFile(AFCONVERT, ["-f", "m4af", "-d", "aac", "-b", String(kbps * 1000), path, temp], {
        timeoutMs: 30 * 60 * 1000,
        signal: ctx.signal,
      });
    },
    ctx.handlers,
  );
}

// MARK: With ffmpeg (optional)

function ff(ffmpeg: string | undefined): string {
  if (!ffmpeg) throw new FileKitError("not-supported", "This needs ffmpeg", "Install it with: brew install ffmpeg");
  return ffmpeg;
}

const ffRun = (ffmpeg: string, args: string[], ctx: Pick<MediaContext, "signal">) =>
  runFile(ffmpeg, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], {
    timeoutMs: 60 * 60 * 1000,
    signal: ctx.signal,
  });

export async function changeFrameRate(path: string, fps: number, ffmpeg: string | undefined, ctx: MediaContext) {
  const bin = ff(ffmpeg);
  return produceViaTemp(
    dirname(path),
    mediaName(path, ` (${fps} fps)`, "mp4"),
    async (temp) => {
      await ffRun(bin, ["-i", path, "-filter:v", `fps=${fps}`, "-c:a", "copy", "-f", "mp4", temp], ctx);
    },
    ctx.handlers,
  );
}

interface StreamSummary {
  video?: { width: number; height: number };
  audio: boolean;
  duration: number;
}

/** What a file contains, from ffprobe (installed next to ffmpeg). Unknown details stay undefined. */
export async function probeStreams(ffmpeg: string, path: string, signal?: AbortSignal): Promise<StreamSummary> {
  try {
    const { stdout } = await runFile(
      join(dirname(ffmpeg), "ffprobe"),
      ["-v", "error", "-show_streams", "-show_format", "-of", "json", path],
      { timeoutMs: 30_000, signal },
    );
    const data = JSON.parse(stdout) as {
      streams?: { codec_type?: string; width?: number; height?: number; disposition?: { attached_pic?: number } }[];
      format?: { duration?: string };
    };
    const streams = data.streams ?? [];
    const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic && s.width && s.height);
    return {
      video: v ? { width: v.width as number, height: v.height as number } : undefined,
      audio: streams.some((s) => s.codec_type === "audio"),
      duration: Number(data.format?.duration) || 0,
    };
  } catch {
    return { video: isAnyVideo(path) ? { width: 0, height: 0 } : undefined, audio: true, duration: 0 };
  }
}

/** The concat filter for `inputs`: every clip is fitted to the first one's size, silence fills missing sound. */
export function mergeFilter(inputs: StreamSummary[], video: boolean): string {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const first = inputs.find((i) => i.video && i.video.width > 0)?.video;
  const w = even(first?.width ?? 1280);
  const h = even(first?.height ?? 720);
  const parts: string[] = [];
  const labels: string[] = [];
  inputs.forEach((input, i) => {
    if (video) {
      parts.push(
        `[${i}:v:0]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v${i}]`,
      );
    }
    parts.push(
      input.audio
        ? `[${i}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
        : `anullsrc=r=48000:cl=stereo:d=${Math.max(0.04, input.duration).toFixed(3)},aformat=sample_fmts=fltp[a${i}]`,
    );
    labels.push(video ? `[v${i}][a${i}]` : `[a${i}]`);
  });
  const out = video ? "[v][a]" : "[a]";
  return `${parts.join(";")};${labels.join("")}concat=n=${inputs.length}:v=${video ? 1 : 0}:a=1${out}`;
}

/**
 * Joins clips or audio files in order, re-encoding so different sources fit together: clips are
 * scaled and letterboxed to the first clip's size, and clips without sound get silence.
 */
export async function mergeMedia(paths: string[], ffmpeg: string | undefined, ctx: MediaContext) {
  const bin = ff(ffmpeg);
  if (paths.length < 2) throw new FileKitError("not-supported", "Select at least two files to merge");
  const summaries = await Promise.all(paths.map((p) => probeStreams(bin, p, ctx.signal)));
  const video = summaries.every((s) => s.video);
  const inputs = paths.flatMap((p) => ["-i", p]);
  return produceViaTemp(
    dirname(paths[0]),
    mediaName(paths[0], " (merged)", video ? "mp4" : "m4a"),
    async (temp) => {
      await ffRun(
        bin,
        [
          ...inputs,
          "-filter_complex",
          mergeFilter(summaries, video),
          ...(video
            ? ["-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p"]
            : ["-map", "[a]"]),
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          ...(video ? ["-movflags", "+faststart"] : []),
          "-f",
          video ? "mp4" : "ipod",
          temp,
        ],
        ctx,
      );
    },
    ctx.handlers,
  );
}

/** EBU R128 loudness normalization (−16 LUFS, good for speech and podcasts). */
export async function normalizeAudio(path: string, ffmpeg: string | undefined, ctx: MediaContext) {
  const bin = ff(ffmpeg);
  return produceViaTemp(
    dirname(path),
    mediaName(path, " (normalized)", "m4a"),
    async (temp) => {
      await ffRun(
        bin,
        ["-i", path, "-vn", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "192k", "-f", "ipod", temp],
        ctx,
      );
    },
    ctx.handlers,
  );
}

/** A PNG of the waveform. */
export async function waveform(path: string, ffmpeg: string | undefined, ctx: MediaContext) {
  const bin = ff(ffmpeg);
  return produceViaTemp(
    dirname(path),
    mediaName(path, " (waveform)", "png"),
    async (temp) => {
      await ffRun(
        bin,
        [
          "-i",
          path,
          "-filter_complex",
          "showwavespic=s=1600x320:colors=0x0A84FF",
          "-frames:v",
          "1",
          "-f",
          "image2",
          temp,
        ],
        ctx,
      );
    },
    ctx.handlers,
  );
}

export interface AudioTags {
  title?: string;
  artist?: string;
  album?: string;
  date?: string;
  genre?: string;
  track?: string;
}

/**
 * Changes title, artist, album and so on in place, without re-encoding. The original is kept in
 * `backupRoot` so Undo can restore it. Optionally replaces the cover art.
 */
export async function editAudioTags(
  path: string,
  tags: AudioTags,
  backupRoot: string,
  ffmpeg: string | undefined,
  ctx: Pick<MediaContext, "signal">,
  artwork?: string,
) {
  const bin = ff(ffmpeg);
  const meta = Object.entries(tags).flatMap(([k, v]) => (v === undefined ? [] : ["-metadata", `${k}=${v}`]));
  const format = { mp3: "mp3", m4a: "ipod", aac: "adts", flac: "flac", wav: "wav", aiff: "aiff", aif: "aiff" }[
    ext(path)
  ];
  if (!format) throw new FileKitError("not-supported", `Tags can't be written to .${ext(path)} files`);
  return replaceWithOutput(
    path,
    async (temp) => {
      const art = artwork
        ? [
            "-i",
            artwork,
            "-map",
            "0:a",
            "-map",
            "1:v",
            "-disposition:v:0",
            "attached_pic",
            "-c:v",
            ext(artwork) === "png" ? "png" : "mjpeg",
          ]
        : ["-map", "0"];
      await ffRun(
        bin,
        [
          "-i",
          path,
          ...art,
          "-c:a",
          "copy",
          ...meta,
          // MP3 and AIFF keep artist and album only in an ID3 tag (version 3 reads everywhere).
          ...(format === "mp3" ? ["-id3v2_version", "3"] : []),
          ...(format === "aiff" ? ["-write_id3v2", "1", "-id3v2_version", "3"] : []),
          "-f",
          format,
          temp,
        ],
        ctx,
      );
    },
    backupRoot,
  );
}
