/**
 * @file optimize.ts
 *
 * @summary Raycast command to optimize selected images.
 * @author Stephen Kaplan <skaplanofficial@gmail.com>
 *
 * Created at     : 2023-07-06 14:55:16
 * Last modified  : 2023-07-18 18:48:32
 */

import { showFailureToast } from "@raycast/utils";

import { parseQuality } from "./utilities/optimizationQuality";
import optimize from "./operations/optimizeOperation";
import runOperation from "./operations/runOperation";
import { getSelectedImages } from "./utilities/utils";

export default async function Command(props: { arguments: { optimizationFactor: string } }) {
  const { optimizationFactor } = props.arguments;

  let quality: number | undefined;
  try {
    quality = parseQuality(optimizationFactor);
  } catch (error) {
    await showFailureToast(error, { title: "Enter a quality from 0 to 100" });
    return;
  }

  const selectedImages = await getSelectedImages();
  await runOperation({
    operation: () => optimize(selectedImages, quality),
    selectedImages,
    inProgressMessage: "Optimization in progress...",
    successMessage: "Optimized",
    failureMessage: "Failed to optimize",
  });
}
