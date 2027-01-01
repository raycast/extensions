import { closeMainWindow, getFrontmostApplication, getSelectedFinderItems } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { isAbsolute } from "node:path";
import { openInWinc } from "./winc";

async function selectedPaths(): Promise<string[]> {
  const app = await getFrontmostApplication();
  if (app.bundleId === "com.apple.finder" || app.name === "Finder") {
    const items = await getSelectedFinderItems();
    return items.map((item) => item.path);
  }
  if (app.name === "Path Finder") {
    // A NUL separator preserves commas and line breaks in filenames.
    const paths = await runAppleScript(`
      tell application "Path Finder"
        set selectedItems to get selection
        if selectedItems is missing value then return ""
        set selectedPaths to {}
        repeat with selectedItem in selectedItems
          set end of selectedPaths to POSIX path of selectedItem
        end repeat
      end tell
      set AppleScript's text item delimiters to character id 0
      return selectedPaths as text
    `);
    return paths ? paths.split("\0") : [];
  }
  return [];
}

export default async function main() {
  let paths: string[];
  try {
    paths = await selectedPaths();
    if (paths.length === 0) {
      paths = [await runAppleScript('tell application "Finder" to return POSIX path of (insertion location as alias)')];
    }
    if (!paths.every(isAbsolute)) throw new Error("Invalid selection");
  } catch {
    await showFailureToast("Select files or open a folder in Finder and check Raycast’s Automation permissions.", {
      title: "Could Not Read Finder or Path Finder",
    });
    return;
  }

  try {
    for (const path of paths) await openInWinc(path);
  } catch {
    await showFailureToast("Check that Winc is installed and the selected items are accessible.", {
      title: "Could Not Open in Winc",
    });
    return;
  }
  await closeMainWindow();
}
