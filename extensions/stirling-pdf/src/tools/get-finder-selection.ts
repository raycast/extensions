import { getSelectedFinderItems } from "@raycast/api";
import { filterFiles } from "../lib/finder";
import { FILE_MANAGER } from "../lib/platform";

/**
 * Returns the absolute paths of the files selected in Finder (File Explorer on Windows). Call it when the user refers to the selected files,
 * then pass the paths to the other tools.
 */
export default async function tool() {
  try {
    const items = await getSelectedFinderItems();
    const files = filterFiles(items.map((item) => item.path));
    return files.length > 0 ? { files } : { files, note: `No file is selected in ${FILE_MANAGER}.` };
  } catch {
    return { files: [], note: `${FILE_MANAGER} is not the frontmost app, or nothing is selected.` };
  }
}
