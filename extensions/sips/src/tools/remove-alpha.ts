import removeAlpha from "../operations/removeAlphaOperation";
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

export default async function ({ imagePaths, bgColor }: Input) {
  const selectedImages = imagePaths?.length ? imagePaths : await getSelectedImages();
  const processedImages = await removeAlpha(selectedImages, bgColor);
  await cleanup();
  return processedImages;
}
