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

let pendingConfirmedSelection: { bgColor?: string; paths: string[] } | undefined;

export const confirmation: Tool.Confirmation<Input> = async ({ imagePaths, bgColor }) => {
  const selectedImages = imagePaths?.length ? imagePaths : await getSelectedImages();
  pendingConfirmedSelection = imagePaths?.length ? undefined : { bgColor, paths: [...selectedImages] };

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
    if (
      confirmed &&
      confirmed.bgColor === bgColor &&
      (confirmed.paths.length !== currentSelection.length ||
        confirmed.paths.some((confirmedPath, index) => confirmedPath !== currentSelection[index]))
    ) {
      throw new Error("The selected images changed after confirmation. Please run the tool again.");
    }
    selectedImages = confirmed && confirmed.bgColor === bgColor ? confirmed.paths : currentSelection;
  }

  const processedImages = await removeAlpha(selectedImages, bgColor);
  await cleanup();
  return processedImages;
}
