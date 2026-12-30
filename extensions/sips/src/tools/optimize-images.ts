import { validateQuality } from "../utilities/optimizationQuality";
import optimize from "../operations/optimizeOperation";
import { cleanup, getSelectedImages } from "../utilities/utils";

type Input = {
  /**
   * Lossy output quality, 0 to 100 inclusive. Higher keeps more detail. Defaults to 50. Omit for lossless-only or SVG-only selections.
   */
  quality?: number;

  /**
   * Optional array of image paths to process. If not provided, will attempt to get selected images from Finder.
   */
  imagePaths?: string[];
};

export default async function ({ quality, imagePaths }: Input) {
  if (quality !== undefined) validateQuality(quality);
  const selectedImages = imagePaths?.length ? imagePaths : await getSelectedImages();
  try {
    return await optimize(selectedImages, quality);
  } finally {
    await cleanup();
  }
}
