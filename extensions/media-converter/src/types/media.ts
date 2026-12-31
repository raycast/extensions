import { type PreferenceValues } from "@raycast/api";
import imagePreferencesConfig from "../config/image-preferences.json";

type Range<
  START extends number,
  END extends number,
  ARR extends unknown[] = [],
  ACC extends number = never,
> = ARR["length"] extends END
  ? ACC | END
  : Range<START, END, [...ARR, 1], ARR["length"] extends START ? ARR["length"] : ACC | ARR["length"]>;

// =============================================================================
// Media Converter Type Declarations
// =============================================================================

// Simple range type for percentages (0-100)
export type Percentage = Range<0, 100>;

// Quality level presets (user-friendly)
export type QualityLevel = "lowest" | "low" | "medium" | "high" | "highest";

// Basic format extensions
export const INPUT_VIDEO_EXTENSIONS = [
  ".mov",
  ".mp4",
  ".avi",
  ".mkv",
  ".mpg",
  ".webm",
  ".ts",
  ".mpeg",
  ".vob",
  ".m2ts",
  ".mts",
  ".m4v",
  ".flv",
  ".3gp",
  ".asf",
  ".wmv",
  ".rmvb",
  ".ogv",
  ".mxf",
  ".nut",
  ".dv",
  ".gxf",
  ".rm",
  ".cdxl",
  ".wtv",
  ".m3u8",
  ".mpd",
  ".seg",
  ".txd",
] as const;
export const INPUT_IMAGE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".tiff",
  ".tif",
  ".avif",
  ".bmp",
  ".pcx",
  ".tga",
  ".ras",
  ".sgi",
  ".ppm",
  ".pgm",
  ".pbm",
  ".pnm",
  ".xbm",
  ".xpm",
  ".ico",
  ".jp2",
  ".j2k",
  ".pcd",
  ".cin",
  ".wbmp",
  ".xface",
] as const;
export const INPUT_AUDIO_EXTENSIONS = [
  ".mp3",
  ".aac",
  ".wav",
  ".m4a",
  ".flac",
  ".aif",
  ".aiff",
  ".ogg",
  ".oga",
  ".alac",
  ".wma",
  ".opus",
  ".amr",
  ".caf",
  ".au",
  ".snd",
  ".ape",
  ".dsf",
  ".dff",
  ".mpc",
  ".wv",
  ".spx",
  ".xa",
  ".ra",
] as const;

export const OUTPUT_VIDEO_EXTENSIONS = [".mp4", ".avi", ".mov", ".mkv", ".mpg", ".webm"] as const;
export const OUTPUT_AUDIO_EXTENSIONS = [".mp3", ".aac", ".wav", ".flac", ".m4a"] as const;
export const OUTPUT_IMAGE_EXTENSIONS = [".jpg", ".png", ".webp", ".heic", ".tiff", ".avif"] as const;
export const OUTPUT_GIF_EXTENSIONS = [".gif"] as const;

export const INPUT_ALL_EXTENSIONS = [
  ...INPUT_VIDEO_EXTENSIONS,
  ...INPUT_IMAGE_EXTENSIONS,
  ...INPUT_AUDIO_EXTENSIONS,
] as const;

export const OUTPUT_ALL_EXTENSIONS = [
  ...OUTPUT_VIDEO_EXTENSIONS,
  ...OUTPUT_AUDIO_EXTENSIONS,
  ...OUTPUT_IMAGE_EXTENSIONS,
  ...OUTPUT_GIF_EXTENSIONS,
] as const;

// =============================================================================
// Media Type Definitions
// =============================================================================

export type MediaType = "image" | "audio" | "video";

export type InputVideoExtension = (typeof INPUT_VIDEO_EXTENSIONS)[number];
export type InputImageExtension = (typeof INPUT_IMAGE_EXTENSIONS)[number];
export type InputAudioExtension = (typeof INPUT_AUDIO_EXTENSIONS)[number];

export type OutputVideoExtension = (typeof OUTPUT_VIDEO_EXTENSIONS)[number];
export type OutputImageExtension = (typeof OUTPUT_IMAGE_EXTENSIONS)[number];
export type OutputAudioExtension = (typeof OUTPUT_AUDIO_EXTENSIONS)[number];
export type OutputGifExtension = (typeof OUTPUT_GIF_EXTENSIONS)[number];

export type AllOutputExtension =
  | OutputVideoExtension
  | OutputAudioExtension
  | OutputImageExtension
  | OutputGifExtension;
// =============================================================================

export type ImageQuality = {
  ".jpg": Percentage;
  ".png": "png-24" | "png-8";
  ".webp": Percentage | "lossless";
  ".heic": Percentage;
  ".tiff": "deflate" | "lzw";
  ".avif": Percentage;
};

// =============================================================================
// Audio Quality Settings
// =============================================================================

export const AUDIO_BITRATES = ["64", "96", "128", "160", "192", "224", "256", "320"] as const;
export type AudioBitrate = (typeof AUDIO_BITRATES)[number];
export const AUDIO_SAMPLE_RATES = ["22050", "44100", "48000", "96000"] as const;
export type AudioSampleRate = (typeof AUDIO_SAMPLE_RATES)[number];
export const AUDIO_BIT_DEPTH = ["16", "24", "32"] as const;
export type AudioBitDepth = (typeof AUDIO_BIT_DEPTH)[number];
export const AUDIO_PROFILES = ["aac_low", "aac_he", "aac_he_v2"] as const;
export type AudioProfile = (typeof AUDIO_PROFILES)[number];
export const AUDIO_COMPRESSION_LEVEL = ["0", "1", "2", "3", "4", "5", "6", "7", "8"] as const;
export type AudioCompressionLevel = (typeof AUDIO_COMPRESSION_LEVEL)[number];

export type AudioControlType = "bitrate" | "vbr" | "profile" | "sampleRate" | "bitDepth" | "compressionLevel";

export type AudioQuality = {
  ".mp3": { bitrate: AudioBitrate; vbr?: boolean };
  ".aac": { bitrate: AudioBitrate; profile?: AudioProfile };
  ".m4a": AudioQuality[".aac"];
  ".wav": { sampleRate: AudioSampleRate; bitDepth: AudioBitDepth };
  ".flac": {
    compressionLevel: AudioCompressionLevel;
    sampleRate: AudioSampleRate;
    bitDepth: "16" | "24";
  };
};

// =============================================================================
// Video Quality Settings
// =============================================================================

export const VIDEO_ENCODING_MODES = ["crf", "vbr", "vbr-2-pass"] as const;
export type VideoEncodingMode = (typeof VIDEO_ENCODING_MODES)[number];

export const VIDEO_CODECS = ["h264", "h264-nvenc", "hevc", "hevc-nvenc", "av1", "av1-nvenc"] as const;
export type VideoCodec = (typeof VIDEO_CODECS)[number];

// Runtime object for video quality settings (for minimal redundancy)
const VIDEO_QUALITY_OBJECT = {
  ".mp4": [
    { codec: "h264", encodingMode: "crf", crf: 75, preset: "medium" },
    { codec: "h264", encodingMode: "vbr", bitrate: "2000", maxBitrate: "", preset: "medium" },
    { codec: "h264", encodingMode: "vbr-2-pass", bitrate: "2000", maxBitrate: "", preset: "medium" },
  ],
  ".avi": [
    { encodingMode: "vbr", bitrate: "2000", maxBitrate: "" },
    { encodingMode: "vbr-2-pass", bitrate: "2000", maxBitrate: "" },
  ],
  ".mov": [{ variant: "standard" }],
  ".mkv": [
    { codec: "hevc", encodingMode: "crf", crf: 75, preset: "medium" },
    { codec: "hevc", encodingMode: "vbr", bitrate: "2000", maxBitrate: "", preset: "medium" },
    { codec: "hevc", encodingMode: "vbr-2-pass", bitrate: "2000", maxBitrate: "", preset: "medium" },
  ],
  ".mpg": [
    { encodingMode: "crf", crf: 75 },
    { encodingMode: "vbr", bitrate: "2000", maxBitrate: "" },
    { encodingMode: "vbr-2-pass", bitrate: "2000", maxBitrate: "" },
  ],
  ".webm": [
    { encodingMode: "crf", crf: 60, quality: "good" },
    { encodingMode: "vbr", bitrate: "2000", maxBitrate: "", quality: "good" },
    { encodingMode: "vbr-2-pass", bitrate: "2000", maxBitrate: "", quality: "good" },
  ],
} as const;

// Derive VideoQuality type from VIDEO_QUALITY_OBJECT (with generalized codec union for .mp4/.mkv)
type WidenCodec<T> = T extends { codec: string } ? Omit<T, "codec"> & { codec?: VideoCodec } : T;
export type VideoQuality = {
  [K in keyof typeof VIDEO_QUALITY_OBJECT]: WidenCodec<(typeof VIDEO_QUALITY_OBJECT)[K][number]>;
};

// Generate allowed encoding modes from VIDEO_QUALITY_OBJECT
export const ALLOWED_VIDEO_ENCODING_MODES: Record<OutputVideoExtension, VideoEncodingMode[]> = Object.fromEntries(
  Object.entries(VIDEO_QUALITY_OBJECT).map(([ext, arr]) => [
    ext,
    arr
      .map((q) => (typeof q === "object" && "encodingMode" in q ? q.encodingMode : null))
      .filter((m): m is VideoEncodingMode => m !== null),
  ]),
) as Record<OutputVideoExtension, VideoEncodingMode[]>;

export const VIDEO_BITRATE = [
  "50000",
  "40000",
  "30000",
  "25000",
  "20000",
  "15000",
  "10000",
  "8000",
  "5000",
  "4000",
  "3000",
  "2000",
  "1500",
  "1000",
  "750",
  "500",
] as const;
export type VideoBitrate = (typeof VIDEO_BITRATE)[number];
export const VIDEO_MAX_BITRATE = ["", ...VIDEO_BITRATE] as const;
export type VideoMaxBitrate = (typeof VIDEO_MAX_BITRATE)[number];
export const VIDEO_PRESET = [
  "veryslow",
  "slower",
  "slow",
  "medium",
  "fast",
  "faster",
  "veryfast",
  "superfast",
  "ultrafast",
] as const;
export type VideoPreset = (typeof VIDEO_PRESET)[number];
export const PRORES_VARIANTS = ["4444xq", "4444", "hq", "standard", "lt", "proxy"] as const;
export type ProResVariant = (typeof PRORES_VARIANTS)[number];
export const VP9_QUALITY = ["best", "good", "realtime"] as const;
export type VP9Quality = (typeof VP9_QUALITY)[number];

export type VideoControlType =
  | "codec"
  | "encodingMode"
  | "crf"
  | "vbr"
  | "vbr-2-pass"
  | "bitrate"
  | "maxBitrate"
  | "preset"
  | "quality"
  | "variant";

// =============================================================================
// GIF Quality Settings
// =============================================================================

export const GIF_FPS = ["10", "15", "24", "30"] as const;
export type GifFps = (typeof GIF_FPS)[number];
export const GIF_WIDTH = ["original", "480", "720", "1080"] as const;
export type GifWidth = (typeof GIF_WIDTH)[number];

export type GifQuality = {
  ".gif": { fps: GifFps; width: GifWidth; loop: boolean };
};

// =============================================================================
// Universal Quality Type
// =============================================================================

export type QualitySettings = ImageQuality | AudioQuality | VideoQuality | GifQuality;
export type AllControlType = VideoControlType | AudioControlType | "qualityLevel";

// =============================================================================
// Trim Options
// =============================================================================

export type TrimOptions = {
  /** Start time string in HH:MM:SS[.mmm] or bare seconds. Empty/undefined = no trim at start. */
  start?: string;
  /** End time string in HH:MM:SS[.mmm] or bare seconds. Empty/undefined = no trim at end. */
  end?: string;
};

// =============================================================================
// Preset Type (built-in + user-defined)
// =============================================================================

export type Preset = {
  id: string;
  name: string;
  builtIn?: boolean;
  mediaType: MediaType | "gif";
  outputFormat: AllOutputExtension;
  quality: QualitySettings;
  trim?: TrimOptions;
  stripMetadata?: boolean;
  removeLocation?: boolean;
  preserveFileDates?: boolean;
  replaceOriginal?: boolean;
  outputDir?: string;
  description?: string;
};

// ---------------- Video builder factory ----------------

export function buildVideoQuality<K extends OutputVideoExtension>(
  format: K,
  overrides?: Partial<{
    codec: VideoCodec;
    encodingMode: VideoEncodingMode;
    crf: number;
    bitrate: VideoBitrate;
    maxBitrate: VideoMaxBitrate;
    preset: VideoPreset;
    quality: VP9Quality;
    variant: ProResVariant;
  }>,
  base?: VideoQuality[K],
): VideoQuality[K] {
  const options = (VIDEO_QUALITY_OBJECT as Record<string, readonly unknown[]>)[format] ?? [];

  // MOV (ProRes-style): only variant
  if (format === ".mov") {
    const fallbackVariant =
      base && typeof base === "object" && "variant" in (base as Record<string, unknown>)
        ? (base as Record<string, unknown>).variant
        : ((options[0] as Record<string, unknown>)?.variant ?? PRORES_VARIANTS[0]);
    const selected = (overrides && overrides.variant) || (fallbackVariant as ProResVariant);
    return { variant: selected } as VideoQuality[K];
  }

  // Determine allowed modes and a sane default
  const allowedModes: readonly VideoEncodingMode[] =
    (ALLOWED_VIDEO_ENCODING_MODES as Record<string, readonly VideoEncodingMode[]>)[format] ??
    (VIDEO_ENCODING_MODES as readonly VideoEncodingMode[]);
  const baseMode =
    base && typeof base === "object" && "encodingMode" in (base as Record<string, unknown>)
      ? ((base as Record<string, unknown>).encodingMode as VideoEncodingMode | undefined)
      : undefined;
  const defaultMode = baseMode && allowedModes.includes(baseMode) ? baseMode : (allowedModes[0] ?? "crf");
  const mode =
    overrides && overrides.encodingMode && allowedModes.includes(overrides.encodingMode)
      ? overrides.encodingMode
      : (defaultMode as VideoEncodingMode);

  // Find the prototype/default entry for that mode in VIDEO_QUALITY_OBJECT
  const proto =
    (options as readonly Record<string, unknown>[]).find((o) => (o as Record<string, unknown>).encodingMode === mode) ??
    (options[0] as Record<string, unknown>) ??
    {};

  const supportsCodec = format === ".mp4" || format === ".mkv";
  const codec = supportsCodec
    ? ((overrides && overrides.codec && VIDEO_CODECS.includes(overrides.codec) ? overrides.codec : undefined) ??
      (base && ((base as Record<string, unknown>).codec as VideoCodec | undefined)) ??
      ((proto as Record<string, unknown>).codec as VideoCodec | undefined))
    : undefined;

  if (mode === "crf") {
    const crf =
      overrides && typeof overrides.crf === "number"
        ? overrides.crf
        : ((base && ((base as Record<string, unknown>).crf as number | undefined)) ??
          ((proto as Record<string, unknown>).crf as number | undefined));
    const preset =
      overrides && overrides.preset
        ? overrides.preset
        : ((base && ((base as Record<string, unknown>).preset as VideoPreset | undefined)) ??
          ((proto as Record<string, unknown>).preset as VideoPreset | undefined));
    return {
      ...(codec ? { codec } : {}),
      encodingMode: "crf",
      crf: crf as number,
      ...(preset ? { preset } : {}),
    } as VideoQuality[K];
  }

  // vbr / vbr-2-pass
  const bitrate =
    overrides && overrides.bitrate
      ? overrides.bitrate
      : ((base && ((base as Record<string, unknown>).bitrate as VideoBitrate | undefined)) ??
        ((proto as Record<string, unknown>).bitrate as VideoBitrate | undefined));
  const maxBitrate =
    overrides && overrides.maxBitrate
      ? overrides.maxBitrate
      : ((base && ((base as Record<string, unknown>).maxBitrate as VideoMaxBitrate | undefined)) ??
        ((proto as Record<string, unknown>).maxBitrate as VideoMaxBitrate | undefined));
  const preset =
    overrides && overrides.preset
      ? overrides.preset
      : ((base && ((base as Record<string, unknown>).preset as VideoPreset | undefined)) ??
        ((proto as Record<string, unknown>).preset as VideoPreset | undefined));
  const quality =
    overrides && overrides.quality
      ? overrides.quality
      : ((base && ((base as Record<string, unknown>).quality as VP9Quality | undefined)) ??
        ((proto as Record<string, unknown>).quality as VP9Quality | undefined));

  const result: Record<string, unknown> = {};
  if (codec) result.codec = codec;
  result.encodingMode = mode;
  if (bitrate) result.bitrate = bitrate;
  if (maxBitrate !== undefined) result.maxBitrate = maxBitrate;
  if (preset) result.preset = preset;
  if (quality) result.quality = quality;

  return result as VideoQuality[K];
}

// =============================================================================
// Simple Quality Level Mappings
// =============================================================================

export const SIMPLE_QUALITY_MAPPINGS = {
  // Audio quality mappings
  ".mp3": {
    lowest: { bitrate: "96", vbr: false },
    low: { bitrate: "128", vbr: false },
    medium: { bitrate: "192", vbr: true },
    high: { bitrate: "256", vbr: true },
    highest: { bitrate: "320", vbr: true },
  },
  ".aac": {
    lowest: { bitrate: "96", profile: "aac_low" },
    low: { bitrate: "128", profile: "aac_low" },
    medium: { bitrate: "192", profile: "aac_low" },
    high: { bitrate: "256", profile: "aac_low" },
    highest: { bitrate: "320", profile: "aac_low" },
  },
  ".m4a": {
    lowest: { bitrate: "96", profile: "aac_low" },
    low: { bitrate: "128", profile: "aac_low" },
    medium: { bitrate: "192", profile: "aac_low" },
    high: { bitrate: "256", profile: "aac_low" },
    highest: { bitrate: "320", profile: "aac_low" },
  },
  ".wav": {
    lowest: { sampleRate: "22050", bitDepth: "16" },
    low: { sampleRate: "44100", bitDepth: "16" },
    medium: { sampleRate: "44100", bitDepth: "16" },
    high: { sampleRate: "48000", bitDepth: "24" },
    highest: { sampleRate: "96000", bitDepth: "24" },
  },
  ".flac": {
    lowest: { compressionLevel: "8", sampleRate: "44100", bitDepth: "16" },
    low: { compressionLevel: "5", sampleRate: "44100", bitDepth: "16" },
    medium: { compressionLevel: "5", sampleRate: "44100", bitDepth: "16" },
    high: { compressionLevel: "3", sampleRate: "48000", bitDepth: "24" },
    highest: { compressionLevel: "0", sampleRate: "96000", bitDepth: "24" },
  },

  // Video quality mappings
  ".mp4": {
    lowest: { codec: "h264", encodingMode: "crf", crf: 30, preset: "fast" },
    low: { codec: "h264", encodingMode: "crf", crf: 50, preset: "medium" },
    medium: { codec: "h264", encodingMode: "crf", crf: 75, preset: "medium" },
    high: { codec: "h264", encodingMode: "crf", crf: 85, preset: "slow" },
    highest: { codec: "h264", encodingMode: "crf", crf: 95, preset: "slower" },
  },
  ".avi": {
    lowest: { encodingMode: "vbr", bitrate: "1000", maxBitrate: "" },
    low: { encodingMode: "vbr", bitrate: "1500", maxBitrate: "" },
    medium: { encodingMode: "vbr", bitrate: "2000", maxBitrate: "" },
    high: { encodingMode: "vbr", bitrate: "3000", maxBitrate: "" },
    highest: { encodingMode: "vbr", bitrate: "5000", maxBitrate: "" },
  },
  ".mov": {
    lowest: { variant: "proxy" },
    low: { variant: "lt" },
    medium: { variant: "standard" },
    high: { variant: "hq" },
    highest: { variant: "4444" },
  },
  ".mkv": {
    lowest: { codec: "hevc", encodingMode: "crf", crf: 30, preset: "fast" },
    low: { codec: "hevc", encodingMode: "crf", crf: 50, preset: "medium" },
    medium: { codec: "hevc", encodingMode: "crf", crf: 75, preset: "medium" },
    high: { codec: "hevc", encodingMode: "crf", crf: 85, preset: "slow" },
    highest: { codec: "hevc", encodingMode: "crf", crf: 95, preset: "slower" },
  },
  ".mpg": {
    lowest: { encodingMode: "crf", crf: 30 },
    low: { encodingMode: "crf", crf: 50 },
    medium: { encodingMode: "crf", crf: 75 },
    high: { encodingMode: "crf", crf: 85 },
    highest: { encodingMode: "crf", crf: 95 },
  },
  ".webm": {
    lowest: { encodingMode: "crf", crf: 30, quality: "realtime" },
    low: { encodingMode: "crf", crf: 50, quality: "good" },
    medium: { encodingMode: "crf", crf: 60, quality: "good" },
    high: { encodingMode: "crf", crf: 75, quality: "good" },
    highest: { encodingMode: "crf", crf: 90, quality: "best" },
  },
} as const;

export const DEFAULT_SIMPLE_QUALITY: QualityLevel = "high";

// =============================================================================
// Default Quality Settings
// =============================================================================

export const DEFAULT_QUALITIES = {
  // Image defaults
  ".jpg": 80,
  ".png": "png-24",
  ".webp": 80,
  ".heic": 80,
  ".tiff": "deflate",
  ".avif": 80,

  // Audio defaults
  ".mp3": { bitrate: "192", vbr: true },
  ".aac": { bitrate: "192", profile: "aac_low" },
  ".m4a": { bitrate: "192", profile: "aac_low" },
  ".wav": { sampleRate: "44100", bitDepth: "16" },
  ".flac": {
    compressionLevel: "5",
    sampleRate: "44100",
    bitDepth: "16",
  },

  // Video defaults (CRF mode)
  ".mp4": { codec: "h264", encodingMode: "crf", crf: 75, preset: "medium" },
  ".avi": { encodingMode: "vbr", bitrate: "2000", maxBitrate: "" },
  ".mov": { variant: "standard" },
  ".mkv": { codec: "hevc", encodingMode: "crf", crf: 75, preset: "medium" },
  ".mpg": { encodingMode: "crf", crf: 75 },
  ".webm": { encodingMode: "crf", crf: 60, quality: "good" },

  // GIF default
  ".gif": { fps: "15", width: "original", loop: true },
} as const;

// Video VBR defaults (for when switching to VBR modes)
export const DEFAULT_VBR_QUALITIES = {
  ".mp4": { codec: "h264", encodingMode: "vbr", bitrate: "2000", maxBitrate: "", preset: "medium" },
  ".avi": { encodingMode: "vbr", bitrate: "2000", maxBitrate: "" },
  ".mkv": { codec: "hevc", encodingMode: "vbr", bitrate: "2000", maxBitrate: "", preset: "medium" },
  ".mpg": { encodingMode: "vbr", bitrate: "2000", maxBitrate: "" },
  ".webm": { encodingMode: "vbr", bitrate: "2000", maxBitrate: "", quality: "good" },
} as const;

const imagePreferenceDomains = imagePreferencesConfig.valueDomains as Record<string, string[]>;
const percentageStep5Domain = new Set(imagePreferenceDomains.percentageStep5 ?? []);
const webpQualityDomain = new Set(imagePreferenceDomains.webpQuality ?? []);
const pngVariantDomain = new Set(imagePreferenceDomains.pngVariant ?? []);
const tiffCompressionDomain = new Set(imagePreferenceDomains.tiffCompression ?? []);

function parsePercentagePreference(value: unknown, fallback: Percentage): Percentage {
  const normalized = typeof value === "string" ? value : "";
  if (percentageStep5Domain.has(normalized)) {
    return Number(normalized) as Percentage;
  }
  return fallback;
}

function toImageQualitySettings<K extends OutputImageExtension>(format: K, value: ImageQuality[K]): QualitySettings {
  return {
    [format]: value,
  } as unknown as QualitySettings;
}

export function getDefaultImageQuality(format: OutputImageExtension, preferences: PreferenceValues): QualitySettings {
  switch (format) {
    case ".jpg": {
      const fallback = DEFAULT_QUALITIES[".jpg"] as Percentage;
      return toImageQualitySettings(".jpg", parsePercentagePreference(preferences.defaultJpgQuality, fallback));
    }
    case ".webp": {
      const configured = typeof preferences.defaultWebpQuality === "string" ? preferences.defaultWebpQuality : "";
      if (configured === "lossless" && webpQualityDomain.has(configured)) {
        return toImageQualitySettings(".webp", "lossless");
      }
      const fallback = DEFAULT_QUALITIES[".webp"] as Percentage;
      const value =
        configured !== "lossless" && webpQualityDomain.has(configured) ? (Number(configured) as Percentage) : fallback;
      return toImageQualitySettings(".webp", value);
    }
    case ".png": {
      const configured = typeof preferences.defaultPngVariant === "string" ? preferences.defaultPngVariant : "";
      const fallback = DEFAULT_QUALITIES[".png"] as ImageQuality[".png"];
      const value = pngVariantDomain.has(configured) ? (configured as ImageQuality[".png"]) : fallback;
      return toImageQualitySettings(".png", value);
    }
    case ".heic": {
      const fallback = DEFAULT_QUALITIES[".heic"] as Percentage;
      return toImageQualitySettings(".heic", parsePercentagePreference(preferences.defaultHeicQuality, fallback));
    }
    case ".tiff": {
      const configured =
        typeof preferences.defaultTiffCompression === "string" ? preferences.defaultTiffCompression : "";
      const fallback = DEFAULT_QUALITIES[".tiff"] as ImageQuality[".tiff"];
      const value = tiffCompressionDomain.has(configured) ? (configured as ImageQuality[".tiff"]) : fallback;
      return toImageQualitySettings(".tiff", value);
    }
    case ".avif": {
      const fallback = DEFAULT_QUALITIES[".avif"] as Percentage;
      return toImageQualitySettings(".avif", parsePercentagePreference(preferences.defaultAvifQuality, fallback));
    }
    default: {
      const exhaustiveCheck: never = format;
      throw new Error(`Unsupported image format for defaults: ${String(exhaustiveCheck)}`);
    }
  }
}

// =============================================================================
// Helper Functions
// =============================================================================

export function getMediaType(extension: string): MediaType | null {
  extension = extension.toLowerCase();
  if (INPUT_IMAGE_EXTENSIONS.includes(extension as InputImageExtension)) return "image";
  if (INPUT_AUDIO_EXTENSIONS.includes(extension as InputAudioExtension)) return "audio";
  if (INPUT_VIDEO_EXTENSIONS.includes(extension as InputVideoExtension)) return "video";
  return null;
}

/**
 * Return the "category" of an output extension, including GIF as its own bucket.
 * Used by the converter form to choose the right UI controls.
 */
export type OutputCategory = "image" | "audio" | "video" | "gif";

export function getOutputCategory(extension: AllOutputExtension): OutputCategory {
  if (OUTPUT_GIF_EXTENSIONS.includes(extension as OutputGifExtension)) return "gif";
  if (OUTPUT_IMAGE_EXTENSIONS.includes(extension as OutputImageExtension)) return "image";
  if (OUTPUT_AUDIO_EXTENSIONS.includes(extension as OutputAudioExtension)) return "audio";
  return "video";
}

type SimpleQualityMappingExtension = keyof typeof SIMPLE_QUALITY_MAPPINGS;

function isOutputImageExtension(format: AllOutputExtension): format is OutputImageExtension {
  return OUTPUT_IMAGE_EXTENSIONS.includes(format as OutputImageExtension);
}

export function getDefaultQuality(
  format: AllOutputExtension,
  preferences: PreferenceValues,
  qualityLevel?: QualityLevel,
): QualitySettings {
  // Images use preset mapping; when advanced settings are enabled, use DEFAULT_QUALITIES.
  if (!preferences) {
    throw new Error(`fn getDefaultQuality: Provide preferences`);
  }

  if (isOutputImageExtension(format)) {
    return getDefaultImageQuality(format, preferences);
  }

  if (format === ".gif") {
    const fpsPref = typeof preferences.defaultGifFps === "string" ? preferences.defaultGifFps : "";
    const widthPref = typeof preferences.defaultGifWidth === "string" ? preferences.defaultGifWidth : "";
    const fps = (GIF_FPS as readonly string[]).includes(fpsPref) ? (fpsPref as GifFps) : DEFAULT_QUALITIES[".gif"].fps;
    const width = (GIF_WIDTH as readonly string[]).includes(widthPref)
      ? (widthPref as GifWidth)
      : DEFAULT_QUALITIES[".gif"].width;
    return { ".gif": { fps, width, loop: true } } as QualitySettings;
  }

  const preferredVideoCodec =
    typeof preferences.defaultVideoCodec === "string" &&
    (VIDEO_CODECS as readonly string[]).includes(preferences.defaultVideoCodec)
      ? (preferences.defaultVideoCodec as VideoCodec)
      : undefined;

  const applyPreferredCodec = (entry: Record<string, unknown>): Record<string, unknown> => {
    if ((format === ".mp4" || format === ".mkv") && preferredVideoCodec) {
      return { ...entry, codec: preferredVideoCodec };
    }
    return entry;
  };

  if (preferences.moreConversionSettings) {
    const base = DEFAULT_QUALITIES[format as Exclude<AllOutputExtension, ".gif">];
    return {
      [format]: typeof base === "object" && base !== null ? applyPreferredCodec(base as Record<string, unknown>) : base,
    } as QualitySettings;
  }

  if (!qualityLevel) {
    throw new Error(`fn getDefaultQuality: Simple quality mapping is true, provide qualityLevel`);
  }

  if ((format as SimpleQualityMappingExtension) in SIMPLE_QUALITY_MAPPINGS) {
    const mapped = SIMPLE_QUALITY_MAPPINGS[format as SimpleQualityMappingExtension][qualityLevel];
    return {
      [format]:
        typeof mapped === "object" && mapped !== null ? applyPreferredCodec(mapped as Record<string, unknown>) : mapped,
    } as QualitySettings;
  }

  throw new Error(`Unsupported format for simple quality mapping: ${format}`);
}
