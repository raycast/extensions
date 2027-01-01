/**
 * @file remove-alpha.ts
 *
 * @summary Raycast command to remove the alpha channel from selected images and save as RGB PNG.
 */

import { getPreferenceValues, LaunchProps } from "@raycast/api";

import removeAlpha, { parseOpaqueColor } from "./operations/removeAlphaOperation";
import runOperation from "./operations/runOperation";
import { getSelectedImages, showErrorToast } from "./utilities/utils";

export default async function RemoveAlphaCommand(props: LaunchProps<{ arguments: Arguments.RemoveAlpha }>) {
  const { bgcolor } = props.arguments;
  const preferences = getPreferenceValues<Preferences.RemoveAlpha>();

  const colorInput = bgcolor?.trim() || preferences.defaultBgColor?.trim() || "#FFFFFF";
  try {
    parseOpaqueColor(colorInput);
  } catch (error) {
    await showErrorToast("Invalid color string provided.", error as Error);
    return;
  }

  const selectedImages = await getSelectedImages();
  await runOperation({
    operation: () => removeAlpha(selectedImages, colorInput),
    selectedImages,
    inProgressMessage: "Removing alpha channel...",
    successMessage: "Removed alpha channel from",
    failureMessage: "Failed to remove alpha channel from",
  });
}
