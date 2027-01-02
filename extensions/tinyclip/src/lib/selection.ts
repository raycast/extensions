import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { Clipboard, getSelectedFinderItems } from "@raycast/api";
import { isVideo, type Selection, sortSelection } from "./videos.ts";

/** The files selected in Finder. If there are none, a video copied to the clipboard. */
export async function readSelection(): Promise<Selection> {
  const selected = await readFinder();
  if (selected.length > 0) return sortSelection(selected);

  const { file } = await Clipboard.read();
  const copied = file?.startsWith("file://") ? fileURLToPath(file) : file;
  return copied && isVideo(copied) ? sortSelection([copied], true) : sortSelection([]);
}

/** Whether different videos have been selected in Finder since `selection` was read. */
export async function hasChanged(selection: Selection): Promise<boolean> {
  const { videos } = sortSelection(await readFinder());
  return videos.length > 0 && !isDeepStrictEqual(videos, selection.videos);
}

async function readFinder(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((item) => item.path);
  } catch {
    // Raycast rejects when Finder isn't the frontmost app.
    return [];
  }
}
