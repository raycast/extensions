import { getSelectedFinderItems } from "@raycast/api";
import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { Link, LinkingError } from "../link";
import { runOSA } from "./automation";
import { fileLink } from "./file";

export async function currentFolder() {
  // Finder's insertion location describes where a new folder would be created, not necessarily the visible folder.
  const path = await runOSA(
    "AppleScript",
    `if application id "com.apple.finder" is not running then return ""
     tell application id "com.apple.finder"
       if (count of Finder windows) is 0 then
         set currentFolder to insertion location
       else
         set currentFolder to target of front Finder window
       end if
       try
         return POSIX path of (currentFolder as alias)
       on error number -1700
         return ""
       end try
     end tell`,
    "com.apple.finder",
  );
  if (!isAbsolute(path) || !(await stat(path).catch(() => undefined))?.isDirectory()) {
    throw new LinkingError("Open a folder in Finder or select an item.");
  }
  return path;
}

export async function finderLinks(base?: string): Promise<Link[]> {
  const items = await getSelectedFinderItems().catch(() => {
    throw new LinkingError("Bring Finder to the front and try again.");
  });
  if (!items.length) return [fileLink(await currentFolder(), "Finder", base, "folder")];

  return Promise.all(
    items.map(async ({ path }) => {
      const item = await stat(path).catch(() => undefined);
      if (!item) throw new LinkingError("A selected Finder item is unavailable. Check the selection and try again.");
      return fileLink(path, "Finder", base, item.isDirectory() ? "folder" : "file");
    }),
  );
}
