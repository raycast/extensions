import { runFile, spawnFile } from "../shell/run";
import type { Capabilities, Conversion, Converter, ConversionOptions } from "./types";

const AV_IN = ["mov", "mp4", "m4v", "3gp"];
const AUDIO_IN_BUILTIN = ["mp3", "m4a", "wav", "aif", "aiff", "aifc", "caf", "aac", "flac"];
const VIDEO_IN_FFMPEG = [
  "mov",
  "mp4",
  "m4v",
  "mkv",
  "avi",
  "webm",
  "wmv",
  "flv",
  "mpg",
  "mpeg",
  "3gp",
  "ts",
  "mts",
  "m2ts",
];
const AUDIO_IN_FFMPEG = [...AUDIO_IN_BUILTIN, "ogg", "oga", "opus", "wma", "amr"];

/** avconvert presets (built into macOS). */
const AV_PRESETS: {
  id: string;
  label: string;
  ext: string;
  preset: string;
  suffix?: string;
  group: "Video" | "Audio";
}[] = [
  { id: "video:mp4", label: "MP4 (H.264)", ext: "mp4", preset: "PresetHighestQuality", group: "Video" },
  {
    id: "video:hevc",
    label: "HEVC (smaller .mov)",
    ext: "mov",
    preset: "PresetHEVCHighestQuality",
    suffix: " (HEVC)",
    group: "Video",
  },
  { id: "video:1080p", label: "1080p MP4", ext: "mp4", preset: "Preset1920x1080", suffix: " (1080p)", group: "Video" },
  { id: "video:720p", label: "720p MP4", ext: "mp4", preset: "Preset1280x720", suffix: " (720p)", group: "Video" },
  { id: "video:m4a", label: "Extract Audio (M4A)", ext: "m4a", preset: "PresetAppleM4A", group: "Audio" },
];

export const avconvertConverter: Converter = {
  id: "avconvert",
  name: "avconvert (built in)",
  inputExtensions: AV_IN,
  outputExtensions: ["mp4", "mov", "m4a"],
  isAvailable: (caps) => Boolean(caps.tools.avconvert),
  conversions(ext) {
    if (!AV_IN.includes(ext)) {
      return [];
    }
    return AV_PRESETS.filter((p) => !(p.ext === ext && !p.suffix)).map((p) => ({
      id: p.id,
      label: p.label,
      group: p.group,
      outputExtension: p.ext,
      nameSuffix: p.suffix,
      via: "avconvert",
    }));
  },
  async convert(input, output, conversion, options, caps) {
    const preset = AV_PRESETS.find((p) => p.id === conversion.id);
    if (!preset) {
      throw new Error(`Unknown video conversion ${conversion.id}`);
    }
    await spawnFile(
      caps.tools.avconvert as string,
      ["--source", input, "--output", output, "--preset", preset.preset, "--progress"],
      {
        signal: options.signal,
        onLine: (line) => {
          const m = /Progress:?\s*([\d.]+)/i.exec(line);
          if (m && options.onProgress) {
            const v = Number(m[1]);
            options.onProgress(v > 1 ? v / 100 : v);
          }
        },
      },
    );
  },
};

/** afconvert targets (built into macOS). */
const AF_TARGETS: { id: string; label: string; ext: string; args: string[] }[] = [
  { id: "audio:m4a", label: "M4A (AAC)", ext: "m4a", args: ["-f", "m4af", "-d", "aac", "-s", "2", "-q", "127"] },
  { id: "audio:wav", label: "WAV", ext: "wav", args: ["-f", "WAVE", "-d", "LEI16"] },
  { id: "audio:aiff", label: "AIFF", ext: "aiff", args: ["-f", "AIFF", "-d", "BEI16"] },
  { id: "audio:flac", label: "FLAC", ext: "flac", args: ["-f", "flac", "-d", "flac"] },
];

const sameAudio = (a: string, b: string) => a === b || (["aif", "aiff", "aifc"].includes(a) && b === "aiff");

export const afconvertConverter: Converter = {
  id: "afconvert",
  name: "afconvert (built in)",
  inputExtensions: AUDIO_IN_BUILTIN,
  outputExtensions: AF_TARGETS.map((t) => t.ext),
  isAvailable: (caps) => Boolean(caps.tools.afconvert),
  conversions(ext) {
    if (!AUDIO_IN_BUILTIN.includes(ext)) {
      return [];
    }
    return AF_TARGETS.filter((t) => !sameAudio(ext, t.ext)).map((t) => ({
      id: t.id,
      label: t.label,
      group: "Audio",
      outputExtension: t.ext,
      via: "afconvert",
    }));
  },
  async convert(input, output, conversion, options, caps) {
    const target = AF_TARGETS.find((t) => t.id === conversion.id);
    if (!target) {
      throw new Error(`Unknown audio conversion ${conversion.id}`);
    }
    await runFile(caps.tools.afconvert as string, [...target.args, input, output], {
      signal: options.signal,
      timeoutMs: 60 * 60 * 1000,
    });
  },
};

const FF_VIDEO: {
  id: string;
  label: string;
  ext: string;
  args: string[];
  suffix?: string;
  group: "Video" | "Audio";
}[] = [
  {
    id: "video:mp4",
    label: "MP4 (H.264)",
    ext: "mp4",
    args: [
      "-c:v",
      "libx264",
      "-crf",
      "23",
      "-preset",
      "medium",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
    ],
    group: "Video",
  },
  {
    id: "video:webm",
    label: "WebM (VP9)",
    ext: "webm",
    args: ["-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-c:a", "libopus"],
    group: "Video",
  },
  {
    id: "video:gif",
    label: "Animated GIF",
    ext: "gif",
    args: [
      "-vf",
      "fps=12,scale='min(640,iw)':-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
      "-loop",
      "0",
    ],
    group: "Video",
  },
  {
    id: "video:mp3",
    label: "Extract Audio (MP3)",
    ext: "mp3",
    args: ["-vn", "-c:a", "libmp3lame", "-q:a", "2"],
    group: "Audio",
  },
  {
    id: "video:m4a",
    label: "Extract Audio (M4A)",
    ext: "m4a",
    args: ["-vn", "-c:a", "aac", "-b:a", "256k"],
    group: "Audio",
  },
];
const FF_AUDIO: { id: string; label: string; ext: string; args: string[] }[] = [
  { id: "audio:mp3", label: "MP3", ext: "mp3", args: ["-vn", "-c:a", "libmp3lame", "-q:a", "2"] },
  { id: "audio:m4a", label: "M4A (AAC)", ext: "m4a", args: ["-vn", "-c:a", "aac", "-b:a", "256k"] },
  { id: "audio:wav", label: "WAV", ext: "wav", args: ["-vn", "-c:a", "pcm_s16le"] },
  { id: "audio:flac", label: "FLAC", ext: "flac", args: ["-vn", "-c:a", "flac"] },
  { id: "audio:opus", label: "Opus", ext: "opus", args: ["-vn", "-c:a", "libopus", "-b:a", "160k"] },
];

async function durationSeconds(input: string, caps: Capabilities, signal?: AbortSignal): Promise<number | undefined> {
  if (!caps.tools.ffprobe) {
    return undefined;
  }
  try {
    const { stdout } = await runFile(
      caps.tools.ffprobe,
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", input],
      { signal, timeoutMs: 30_000 },
    );
    const value = Number.parseFloat(stdout.trim());
    return Number.isFinite(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Parses ffmpeg `-progress` lines ("out_time_us=1234567"). */
export function progressFromLine(line: string, duration: number | undefined): number | undefined {
  const m = /^out_time_(?:us|ms)=(\d+)$/.exec(line.trim());
  if (!m || !duration) {
    return undefined;
  }
  return Math.min(1, Number(m[1]) / 1_000_000 / duration);
}

export const ffmpegConverter: Converter = {
  id: "ffmpeg",
  name: "ffmpeg",
  inputExtensions: [...new Set([...VIDEO_IN_FFMPEG, ...AUDIO_IN_FFMPEG])],
  outputExtensions: [...new Set([...FF_VIDEO, ...FF_AUDIO].map((t) => t.ext))],
  isAvailable: (caps) => Boolean(caps.tools.ffmpeg),
  conversions(ext) {
    if (VIDEO_IN_FFMPEG.includes(ext)) {
      return FF_VIDEO.filter((t) => t.ext !== ext).map((t) => ({
        id: t.id,
        label: t.label,
        group: t.group,
        outputExtension: t.ext,
        nameSuffix: t.suffix,
        via: "ffmpeg",
      }));
    }
    if (AUDIO_IN_FFMPEG.includes(ext)) {
      return FF_AUDIO.filter((t) => !sameAudio(ext, t.ext)).map((t) => ({
        id: t.id,
        label: t.label,
        group: "Audio",
        outputExtension: t.ext,
        via: "ffmpeg",
      }));
    }
    return [];
  },
  async convert(input, output, conversion: Conversion, options: ConversionOptions, caps) {
    const target = [...FF_VIDEO, ...FF_AUDIO].find((t) => t.id === conversion.id);
    if (!target) {
      throw new Error(`Unknown media conversion ${conversion.id}`);
    }
    const duration = await durationSeconds(input, caps, options.signal);
    // -n: never overwrite. -nostdin: never wait for input. "file:" stops names being read as protocols.
    await spawnFile(
      caps.tools.ffmpeg as string,
      [
        "-hide_banner",
        "-nostdin",
        "-n",
        "-loglevel",
        "error",
        "-progress",
        "pipe:1",
        "-i",
        `file:${input}`,
        ...target.args,
        `file:${output}`,
      ],
      {
        signal: options.signal,
        onLine: (line) => {
          const fraction = progressFromLine(line, duration);
          if (fraction !== undefined) {
            options.onProgress?.(fraction);
          }
        },
      },
    );
  },
};
