import { homedir } from "os";
import { ComprestoApp, supportsRichOptions } from "./checkInstall";
import { DeeplinkParams } from "./deeplink";
import { FileKind } from "./files";
import { CompressOptions, TARGET_SIZE_QUALITY } from "./options";

/** What a form or command has to decide about a run, beyond the remembered options. */
export type RunChoices = {
  removeInputFile: boolean;
  outputFileName?: string;
  copyToClipboard?: boolean;
};

/** Which form sections apply. Folders may hold any kind of file, so they count as every kind. */
export type Selection = {
  kinds: Set<FileKind>;
  has: (kind: Exclude<FileKind, "folder" | "unsupported">) => boolean;
  hasFolder: boolean;
};

export const describeKinds = (kinds: FileKind[]): Selection => {
  const set = new Set(kinds);
  return {
    kinds: set,
    has: (kind) => set.has(kind) || set.has("folder"),
    hasFolder: set.has("folder"),
  };
};

const UNITS: Record<string, number> = { kb: 1024, mb: 1024 * 1024, gb: 1024 * 1024 * 1024 };

/** Parses sizes such as "8 MB", "500kb" or "1.5 GB" into bytes. A number without a unit uses `defaultUnit`. */
export const parseSize = (value: string, defaultUnit: "kb" | "mb"): number | undefined => {
  const match = value
    .trim()
    .toLowerCase()
    .match(/^(\d+(?:\.\d+)?)\s*(k|kb|m|mb|g|gb)?$/);
  if (!match) return undefined;
  const amount = Number.parseFloat(match[1]);
  const unit = match[2] ? (match[2].endsWith("b") ? match[2] : `${match[2]}b`) : defaultUnit;
  const bytes = Math.round(amount * UNITS[unit]);
  return bytes > 0 ? bytes : undefined;
};

const parsePositiveInt = (value: string, max?: number): number | undefined => {
  if (!/^\d+$/.test(value.trim())) return undefined;
  const number = Number.parseInt(value, 10);
  if (number <= 0 || (max !== undefined && number > max)) return undefined;
  return number;
};

const needsVideoDimensionValue = (dimension: string) => dimension.startsWith("max");
const needsImageSizeValue = (size: string) => size !== "same";
const needsGifDimensionValue = (dimension: string) => dimension === "percentage" || dimension === "maxWidth";

/** What the form shows, given the selection, the options and the installed app. */
export const getVisibleSections = (options: CompressOptions, selection: Selection, app: ComprestoApp) => {
  const rich = supportsRichOptions(app);
  const usesPreset = rich && options.preset !== "";
  const showsCompression = !usesPreset;
  const videoToGif = options.videoFormat === "gif";
  const audioOnly = options.videoFormat === "mp3";
  const targetSize = rich && options.quality === TARGET_SIZE_QUALITY;

  const video = showsCompression && selection.has("video");
  const image = showsCompression && selection.has("image");
  const gif = showsCompression && selection.has("gif");
  return {
    rich,
    usesPreset,
    quality: showsCompression && (selection.has("video") || selection.has("image") || selection.has("gif")),
    targetSizeAllowed: rich && (selection.has("video") || selection.has("image")),
    videoTargetSize: video && targetSize && !videoToGif && !audioOnly,
    imageTargetSize: image && targetSize,
    video,
    removeAudio: video && !videoToGif && !audioOnly,
    preserveTransparency: video && rich && !videoToGif && !audioOnly,
    videoDimension: video && rich && !videoToGif && !audioOnly,
    videoDimensionValue: video && rich && !videoToGif && !audioOnly && needsVideoDimensionValue(options.videoDimension),
    gifFps: video && rich && videoToGif,
    image,
    imageSize: image && rich,
    imageSizeValue: image && rich && needsImageSizeValue(options.imageSize),
    gifDimension: rich && (gif || (video && videoToGif)),
    gifDimensionValue: rich && (gif || (video && videoToGif)) && needsGifDimensionValue(options.gifDimension),
    pdf: showsCompression && selection.has("pdf"),
    epub: showsCompression && selection.has("epub"),
    aiRenaming: rich && app.supportsAIRenaming && selection.has("image"),
  };
};

export type OptionErrors = Partial<Record<keyof CompressOptions | "outputFileName", string>>;

const isInsideHomeFolder = (folder: string): boolean => {
  const home = homedir();
  return folder === home || folder.startsWith(`${home}/`);
};

/** Checks the fields the form shows. Returns an empty object when everything is valid. */
export const validateOptions = (
  options: CompressOptions,
  selection: Selection,
  app: ComprestoApp,
  choices: RunChoices,
): OptionErrors => {
  const visible = getVisibleSections(options, selection, app);
  const errors: OptionErrors = {};
  if (visible.videoTargetSize && parseSize(options.videoTargetSize, "mb") === undefined) {
    errors.videoTargetSize = "Enter a size such as 8 MB";
  }
  if (visible.imageTargetSize && parseSize(options.imageTargetSize, "kb") === undefined) {
    errors.imageTargetSize = "Enter a size such as 200 KB";
  }
  if (visible.videoDimensionValue && parsePositiveInt(options.videoDimensionValue) === undefined) {
    errors.videoDimensionValue = "Enter a size in pixels";
  }
  if (visible.imageSizeValue) {
    const max = options.imageSize === "percentage" ? 100 : undefined;
    if (parsePositiveInt(options.imageSizeValue, max) === undefined) {
      errors.imageSizeValue = max ? "Enter a percentage from 1 to 100" : "Enter a size in pixels";
    }
  }
  if (visible.gifDimensionValue) {
    const max = options.gifDimension === "percentage" ? 100 : undefined;
    if (parsePositiveInt(options.gifDimensionValue, max) === undefined) {
      errors.gifDimensionValue = max ? "Enter a percentage from 1 to 100" : "Enter a width in pixels";
    }
  }
  if (options.outputFolder && !isInsideHomeFolder(options.outputFolder)) {
    errors.outputFolder = "Choose a folder inside your home folder";
  }
  if (choices.outputFileName && /[/:]/.test(choices.outputFileName)) {
    errors.outputFileName = "A file name can't contain / or :";
  }
  return errors;
};

/** Turns the options into compresto://open options, sending only what applies to the selection. */
export const buildCompressParams = (
  options: CompressOptions,
  selection: Selection,
  app: ComprestoApp,
  choices: RunChoices,
): DeeplinkParams => {
  const visible = getVisibleSections(options, selection, app);
  const params: DeeplinkParams = {};
  const set = (key: string, value: string | number | boolean | undefined, when = true) => {
    if (when && value !== undefined) params[key] = String(value);
  };

  set("preset", options.preset, visible.usesPreset);
  if (visible.quality) {
    // Target size applies to videos and images. GIFs and the fallback for everything else use High.
    set("quality", options.quality === TARGET_SIZE_QUALITY ? "high" : options.quality);
  }
  set("videoTargetSize", parseSize(options.videoTargetSize, "mb"), visible.videoTargetSize);
  set("imageTargetSize", parseSize(options.imageTargetSize, "kb"), visible.imageTargetSize);

  set("videoFormat", options.videoFormat, visible.video);
  set("removeAudio", options.removeAudio, visible.removeAudio);
  set("preserveTransparency", options.preserveTransparency, visible.preserveTransparency);
  set("videoDimension", options.videoDimension, visible.videoDimension);
  set("videoDimensionValue", options.videoDimensionValue.trim(), visible.videoDimensionValue);
  set("gifFps", options.gifFps, visible.gifFps);

  set("imageFormat", options.imageFormat, visible.image);
  set("imageSize", options.imageSize, visible.imageSize);
  set("imageSizeValue", options.imageSizeValue.trim(), visible.imageSizeValue);

  set("gifDimension", options.gifDimension, visible.gifDimension);
  set("gifDimensionValue", options.gifDimensionValue.trim(), visible.gifDimensionValue);

  set("pdfQuality", options.pdfQuality, visible.pdf);
  set("epubQuality", options.epubQuality, visible.epub);

  set("subfolderProcessing", options.includeSubfolders ? "all" : "none", selection.hasFolder);
  set("outputFolder", options.outputFolder || undefined);
  set("fileNameFormat", options.fileNameFormat || undefined);
  set("outputFileName", choices.outputFileName?.trim() || undefined);
  set("removeInputFile", choices.removeInputFile);
  set("aiRenaming", options.aiRenaming === "on", visible.aiRenaming && options.aiRenaming !== "app");
  set("copyToClipboard", true, visible.rich && choices.copyToClipboard === true);
  return params;
};
