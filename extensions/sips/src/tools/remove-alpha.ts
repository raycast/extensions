import { createHash } from "crypto";
import { readFile } from "fs/promises";
import { getPreferenceValues, Tool } from "@raycast/api";
import removeAlpha from "../operations/removeAlphaOperation";
import { ImageResultHandling } from "../utilities/enums";
import { cleanup, getSelectedImages } from "../utilities/utils";

type Input = {
  /**
   * Optional array of image paths to process. If not provided, will attempt to get selected images from Finder.
   */
  imagePaths?: string[];

  /**
   * Optional HEX color (e.g. "#FFFFFF" or "FFFFFF") or HTML color name (e.g. "white") to flatten transparent areas against. Defaults to white ("#FFFFFF").
   */
  bgColor?: string;
};

type SelectionFingerprint = {
  path: string;
  sha256: string;
};

let pendingConfirmedSelection: { bgColor: string; entries: SelectionFingerprint[] } | undefined;

async function fingerprintSelection(paths: string[]): Promise<SelectionFingerprint[]> {
  return Promise.all(
    paths.map(async (filePath) => {
      const contents = await readFile(filePath);
      const sha256 = createHash("sha256").update(contents).digest("hex");
      return { path: filePath, sha256 };
    }),
  );
}

export const confirmation: Tool.Confirmation<Input> = async ({ imagePaths, bgColor }) => {
  const selectedImages = imagePaths?.length ? imagePaths : await getSelectedImages();
  pendingConfirmedSelection = imagePaths?.length
    ? undefined
    : {
        bgColor: bgColor ?? "",
        entries: await fingerprintSelection(selectedImages),
      };

  const { imageResultHandling, defaultBgColor } = getPreferenceValues<Preferences.RemoveAlpha>();
  const targetColor = bgColor?.trim() || defaultBgColor?.trim() || "#FFFFFF";
  const replacesOriginal = imageResultHandling === ImageResultHandling.ReplaceOriginal;

  return {
    message: replacesOriginal
      ? `Remove the alpha channel from ${selectedImages.length === 1 ? "this image" : `${selectedImages.length} images`}? Original PNG files may be overwritten.`
      : `Remove the alpha channel from ${selectedImages.length === 1 ? "this image" : `${selectedImages.length} images`}?`,
    info: [
      { name: "Images", value: selectedImages.join(", ") },
      { name: "Background Color", value: targetColor },
      { name: "Output Mode", value: replacesOriginal ? "Replace Original" : imageResultHandling },
    ],
  };
};

export default async function ({ imagePaths, bgColor }: Input) {
  const confirmed = pendingConfirmedSelection;
  pendingConfirmedSelection = undefined;

  let selectedImages: string[];
  if (imagePaths?.length) {
    selectedImages = imagePaths;
  } else {
    const currentSelection = await getSelectedImages();
    if (confirmed) {
      const currentEntries = await fingerprintSelection(currentSelection);
      const selectionChanged =
        confirmed.bgColor !== (bgColor ?? "") ||
        confirmed.entries.length !== currentEntries.length ||
        confirmed.entries.some(
          (entry, index) => entry.path !== currentEntries[index].path || entry.sha256 !== currentEntries[index].sha256,
        );
      if (selectionChanged) {
        throw new Error("The selected images changed after confirmation. Please run the tool again.");
      }
      selectedImages = confirmed.entries.map((entry) => entry.path);
    } else {
      selectedImages = currentSelection;
    }
  }

  const processedImages = await removeAlpha(selectedImages, bgColor);
  await cleanup();
  return processedImages;
}
