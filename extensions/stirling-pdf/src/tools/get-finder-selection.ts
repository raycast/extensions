import { getSelectedFinderItems } from "@raycast/api";
import { filterFiles } from "../lib/finder";

/**
 * Returns the absolute paths of the files selected in Finder. Call it when the user refers to the selected files,
 * then pass the paths to the other tools.
 */
export default async function tool() {
  try {
    const items = await getSelectedFinderItems();
    const files = filterFiles(items.map((item) => item.path));
    return files.length > 0 ? { files } : { files, note: "No file is selected in Finder." };
  } catch {
    return { files: [], note: "Finder is not the frontmost app, or nothing is selected." };
  }
}
