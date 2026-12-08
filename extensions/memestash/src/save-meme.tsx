import {
  getFrontmostApplication,
  getSelectedFinderItems,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { isSavable } from "./lib/store";
import { readClipboardSource, saveSource } from "./lib/save";

// GIF, PNG, JPEG, WebP, and HEIC files. A selection of other files (such as
// TIFF or BMP) falls through to the clipboard, where macOS also puts a bitmap.
async function selectedFinderImages(): Promise<string[]> {
  try {
    const app = await getFrontmostApplication();
    if (app.bundleId !== "com.apple.finder") return [];
    return (await getSelectedFinderItems())
      .map((item) => item.path)
      .filter(isSavable);
  } catch {
    return [];
  }
}

/**
 * One key, no form: saves the images selected in Finder, or else what is on
 * the clipboard (an X post link, a browser "Copy Image", an image URL, a file,
 * or a bitmap). Add names and keywords later with Edit Details (⌘E).
 */
export default async function Command() {
  try {
    const finderImages = await selectedFinderImages();
    if (finderImages.length > 0) {
      let added = 0;
      let skipped = 0;
      let failed = 0;
      // One file that cannot be read must not stop the others.
      for (const path of finderImages) {
        const result = await saveSource({ kind: "file", path }).catch(
          () => undefined,
        );
        if (!result) failed++;
        else if (result.duplicate) skipped++;
        else added++;
      }
      await showHUD(
        `Saved ${added} meme${added === 1 ? "" : "s"} from Finder` +
          (skipped > 0 ? `, ${skipped} already in MemeStash` : "") +
          (failed > 0 ? `, ${failed} could not be read` : ""),
      );
      return;
    }
    // Read a copied bitmap now. During a slow download, the user may copy
    // something else.
    const source = await readClipboardSource(0, true);
    // A download can take seconds. A HUD shows even when Raycast is closed.
    if (source.kind === "url" && !source.url.startsWith("data:")) {
      await showHUD("Downloading meme…");
    }
    const { entry, duplicate } = await saveSource(source);
    await showHUD(
      duplicate
        ? "Already in MemeStash"
        : `Saved ${entry.file.endsWith(".gif") ? "GIF" : "image"} to MemeStash`,
    );
  } catch (error) {
    await showFailureToast(error, { title: "Could not save meme" });
  }
}
