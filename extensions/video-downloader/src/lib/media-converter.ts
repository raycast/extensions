import { LaunchType, open } from "@raycast/api";
import { crossLaunchCommand } from "raycast-cross-extension";

// Also listed in package.json's crossExtensions, without which crossLaunchCommand does nothing.
const OWNER = "leandro.maia";
const EXTENSION = "media-converter";

/** Opens Media Converter's form with the file filled in, or its Store page if it can't be launched. */
export async function convertWithMediaConverter(file: string): Promise<void> {
  try {
    await crossLaunchCommand({
      name: "convert",
      type: LaunchType.UserInitiated,
      extensionName: EXTENSION,
      ownerOrAuthorName: OWNER,
      context: { prefill: { inputs: [file] } },
    });
  } catch {
    await open(`raycast://extensions/${OWNER}/${EXTENSION}`);
  }
}
