import { runAppleScript } from "@raycast/utils";

import { parseMediaItemIds } from "./model";

/** macOS refused Raycast the right to control Photos (System Settings › Privacy & Security › Automation). */
export class PhotosAutomationError extends Error {
  constructor() {
    super("Raycast may not control Photos. Allow it in System Settings › Privacy & Security › Automation.");
    this.name = "PhotosAutomationError";
  }
}

/** Runs a script on Photos with its values as `argv`, so no text a person typed becomes script. */
async function tellPhotos(script: string, args: string[], options: { timeout: number; signal?: AbortSignal }) {
  try {
    // AppleScript's own notation, not the display form: what the code parses stays unambiguous.
    return await runAppleScript(script, args, { humanReadableOutput: false, ...options });
  } catch (error) {
    const detail = `${(error as { stderr?: string }).stderr ?? ""} ${error instanceof Error ? error.message : ""}`;
    if (/-1743|not authori[sz]ed to send apple events/i.test(detail)) throw new PhotosAutomationError();
    throw error;
  }
}

/**
 * Photos' own search, the one its Search field runs: scenes, people, places, text in the image,
 * media types and its semantic matches, in the language Photos runs in. Returns the matching
 * UUIDs; Photos opens in the background if it isn't running, which takes a few seconds.
 */
export async function searchPhotos(text: string, signal?: AbortSignal): Promise<string[]> {
  const output = await tellPhotos(
    `on run argv
      tell application "Photos" to return search for (item 1 of argv)
    end run`,
    [text],
    { timeout: 60000, signal },
  );
  return parseMediaItemIds(output);
}

/** Exports one item into `folder`: its original files, or the version Photos renders with its edits. */
export async function exportFromPhotos(id: string, folder: string, originals: boolean, signal?: AbortSignal) {
  await tellPhotos(
    `on run argv
      set destination to POSIX file (item 2 of argv)
      tell application "Photos" to export {media item id (item 1 of argv)} to destination ${originals ? "with" : "without"} using originals
    end run`,
    [id, folder],
    { timeout: 120000, signal },
  );
}

/** Shows the item in Photos and brings Photos to the front. */
export async function revealInPhotos(id: string) {
  await tellPhotos(
    `on run argv
      tell application "Photos"
        spotlight media item id (item 1 of argv)
        activate
      end tell
    end run`,
    [id],
    { timeout: 30000 },
  );
}
