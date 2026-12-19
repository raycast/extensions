import { LocalStorage } from "@raycast/api";

export type Option = { title: string; value: string };

export type AIRenamingChoice = "app" | "on" | "off";

/** Choices remembered between runs. Deleting originals and a custom file name are never remembered. */
export type CompressOptions = {
  preset: string;
  quality: string;
  videoTargetSize: string;
  imageTargetSize: string;
  videoFormat: string;
  removeAudio: boolean;
  preserveTransparency: boolean;
  videoDimension: string;
  videoDimensionValue: string;
  gifFps: string;
  imageFormat: string;
  imageSize: string;
  imageSizeValue: string;
  gifDimension: string;
  gifDimensionValue: string;
  pdfQuality: string;
  epubQuality: string;
  includeSubfolders: boolean;
  outputFolder: string;
  fileNameFormat: string;
  aiRenaming: AIRenamingChoice;
};

export const TARGET_SIZE_QUALITY = "fileSize";

export const QUALITY_OPTIONS: Option[] = [
  { title: "Highest", value: "highest" },
  { title: "High", value: "high" },
  { title: "Good", value: "good" },
  { title: "Medium", value: "medium" },
  { title: "Acceptable", value: "acceptable" },
];

export const TARGET_SIZE_OPTION: Option = { title: "Target File Size", value: TARGET_SIZE_QUALITY };

export const VIDEO_FORMAT_OPTIONS: Option[] = [
  { title: "Same as input", value: "same" },
  { title: "MP4", value: "mp4" },
  { title: "MOV", value: "mov" },
  { title: "WebM", value: "webm" },
  { title: "GIF", value: "gif" },
  { title: "MP3 (audio only)", value: "mp3" },
];

export const VIDEO_DIMENSION_OPTIONS: Option[] = [
  { title: "Same as input", value: "same" },
  { title: "4K (2160p)", value: "ultraHD" },
  { title: "Full HD (1080p)", value: "fullHD" },
  { title: "HD (720p)", value: "HD" },
  { title: "Max width", value: "maxWidth" },
  { title: "Max height", value: "maxHeight" },
  { title: "Max long edge", value: "maxLongEdge" },
  { title: "Max short edge", value: "maxShortEdge" },
];

export const GIF_FPS_OPTIONS: Option[] = ["10", "15", "20", "24", "30"].map((fps) => ({
  title: `${fps} fps`,
  value: fps,
}));

export const IMAGE_FORMAT_OPTIONS: Option[] = [
  { title: "Same as input", value: "same" },
  { title: "JPG", value: "jpg" },
  { title: "PNG", value: "png" },
  { title: "WebP", value: "webp" },
  { title: "AVIF", value: "avif" },
];

export const IMAGE_SIZE_OPTIONS: Option[] = [
  { title: "Same as input", value: "same" },
  { title: "Percentage", value: "percentage" },
  { title: "Max width", value: "maxWidth" },
  { title: "Max height", value: "maxHeight" },
  { title: "Max long edge", value: "maxLongEdge" },
  { title: "Max short edge", value: "maxShortEdge" },
];

export const GIF_DIMENSION_OPTIONS: Option[] = [
  { title: "Same as input", value: "same" },
  { title: "75%", value: "threeQuarters" },
  { title: "50%", value: "half" },
  { title: "25%", value: "oneQuarter" },
  { title: "Percentage", value: "percentage" },
  { title: "Max width", value: "maxWidth" },
];

// PDF and EPUB share the same quality levels in the app.
export const DOCUMENT_QUALITY_OPTIONS: Option[] = [
  { title: "Best", value: "best" },
  { title: "High", value: "high" },
  { title: "Balance", value: "balance" },
  { title: "Low", value: "low" },
];

export const AI_RENAMING_OPTIONS: Option[] = [
  { title: "Use app setting", value: "app" },
  { title: "On", value: "on" },
  { title: "Off", value: "off" },
];

export const DEFAULT_OPTIONS: CompressOptions = {
  preset: "",
  quality: "high",
  videoTargetSize: "",
  imageTargetSize: "",
  videoFormat: "same",
  removeAudio: false,
  preserveTransparency: false,
  videoDimension: "same",
  videoDimensionValue: "1920",
  gifFps: "30",
  imageFormat: "same",
  imageSize: "same",
  imageSizeValue: "100",
  gifDimension: "same",
  gifDimensionValue: "100",
  pdfQuality: "balance",
  epubQuality: "balance",
  includeSubfolders: false,
  outputFolder: "",
  fileNameFormat: "",
  aiRenaming: "app",
};

const OPTIONS_KEY = "compressOptions";

type Saved = Partial<Record<keyof CompressOptions, unknown>>;

const pick = (options: Option[], value: unknown, fallback: string): string =>
  typeof value === "string" && options.some((option) => option.value === value) ? value : fallback;
const text = (value: unknown, fallback: string): string => (typeof value === "string" ? value : fallback);
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);

const readSaved = async (): Promise<Saved> => {
  const stored = await LocalStorage.getItem<string>(OPTIONS_KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      return {};
    }
  }
  // Choices saved by version 1 of the extension, before options were stored together.
  return {
    quality: await LocalStorage.getItem<string>("savedQuality"),
    videoFormat: await LocalStorage.getItem<string>("savedVideoFormat"),
    imageFormat: await LocalStorage.getItem<string>("savedImageFormat"),
  };
};

export const loadOptions = async (): Promise<CompressOptions> => {
  const saved = await readSaved();
  const d = DEFAULT_OPTIONS;
  return {
    preset: text(saved.preset, d.preset),
    quality: pick([...QUALITY_OPTIONS, TARGET_SIZE_OPTION], saved.quality, d.quality),
    videoTargetSize: text(saved.videoTargetSize, d.videoTargetSize),
    imageTargetSize: text(saved.imageTargetSize, d.imageTargetSize),
    videoFormat: pick(VIDEO_FORMAT_OPTIONS, saved.videoFormat, d.videoFormat),
    removeAudio: flag(saved.removeAudio, d.removeAudio),
    preserveTransparency: flag(saved.preserveTransparency, d.preserveTransparency),
    videoDimension: pick(VIDEO_DIMENSION_OPTIONS, saved.videoDimension, d.videoDimension),
    videoDimensionValue: text(saved.videoDimensionValue, d.videoDimensionValue),
    gifFps: pick(GIF_FPS_OPTIONS, saved.gifFps, d.gifFps),
    imageFormat: pick(IMAGE_FORMAT_OPTIONS, saved.imageFormat, d.imageFormat),
    imageSize: pick(IMAGE_SIZE_OPTIONS, saved.imageSize, d.imageSize),
    imageSizeValue: text(saved.imageSizeValue, d.imageSizeValue),
    gifDimension: pick(GIF_DIMENSION_OPTIONS, saved.gifDimension, d.gifDimension),
    gifDimensionValue: text(saved.gifDimensionValue, d.gifDimensionValue),
    pdfQuality: pick(DOCUMENT_QUALITY_OPTIONS, saved.pdfQuality, d.pdfQuality),
    epubQuality: pick(DOCUMENT_QUALITY_OPTIONS, saved.epubQuality, d.epubQuality),
    includeSubfolders: flag(saved.includeSubfolders, d.includeSubfolders),
    outputFolder: text(saved.outputFolder, d.outputFolder),
    fileNameFormat: text(saved.fileNameFormat, d.fileNameFormat),
    aiRenaming: pick(AI_RENAMING_OPTIONS, saved.aiRenaming, d.aiRenaming) as AIRenamingChoice,
  };
};

export const saveOptions = async (options: CompressOptions): Promise<void> => {
  await LocalStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
};
