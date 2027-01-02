export type ConversionGroup = "Image" | "Image Tools" | "Document" | "Data" | "Audio" | "Video";

export const GROUP_ORDER: readonly ConversionGroup[] = ["Image", "Image Tools", "Document", "Data", "Video", "Audio"];

export interface Capabilities {
  /** Extensions sips can read (lower-case, with jpg/tif aliases). */
  sipsRead: Set<string>;
  /** Extensions sips can write. */
  sipsWrite: Set<string>;
  /** Absolute paths of tools that were found. */
  tools: Partial<Record<ToolName, string>>;
}

export type ToolName =
  "sips" | "textutil" | "afconvert" | "avconvert" | "osascript" | "ffmpeg" | "ffprobe" | "cwebp" | "dwebp" | "gs";

export interface ConversionOptions {
  /** 1–100, for lossy formats. */
  quality: number;
  /** For resizing: the longest side in pixels. */
  maxDimension?: number;
  signal?: AbortSignal;
  /** 0–1 when the tool reports progress. */
  onProgress?: (fraction: number) => void;
}

export interface Conversion {
  /** Stable id shared by converters that produce the same thing, e.g. "image:png", "video:mp4". */
  id: string;
  label: string;
  group: ConversionGroup;
  /** Output extension without the dot. "same" keeps the input's extension. */
  outputExtension: string;
  /** Added before the extension so the source is never overwritten, e.g. " (1600px)". */
  nameSuffix?: string;
  /** Needs a size before it can run. */
  needsDimension?: boolean;
  /** Which tool does it, shown in the UI. */
  via: string;
}

/**
 * A conversion engine. `conversions` lists what it can do for one input extension given what is
 * installed; `convert` writes `output` (which doesn't exist yet) from `input`.
 */
export interface Converter {
  id: string;
  name: string;
  inputExtensions: readonly string[];
  outputExtensions: readonly string[];
  isAvailable(caps: Capabilities): boolean;
  conversions(inputExtension: string, caps: Capabilities): Conversion[];
  convert(
    input: string,
    output: string,
    conversion: Conversion,
    options: ConversionOptions,
    caps: Capabilities,
  ): Promise<void>;
}
