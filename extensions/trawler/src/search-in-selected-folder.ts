import { getSelectedFinderItems, LaunchProps, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { statSync } from "node:fs";
import { basename, dirname } from "node:path";
import { inFolder, openTrawlerSearch } from "./trawler";

export default async function Command(props: LaunchProps<{ arguments: Arguments.SearchInSelectedFolder }>) {
  let selected: string[] = [];
  try {
    selected = (await getSelectedFinderItems()).map((item) => item.path.replace(/\/$/, ""));
  } catch {
    // Finder isn't the app in front, or nothing is selected.
  }
  // A selected file stands for the folder it's in. Several folders are searched together.
  // If an item can't be read (a share that just went away), say so rather than search somewhere else.
  const folders: string[] = [];
  for (const path of selected) {
    let isFolder: boolean;
    try {
      isFolder = statSync(path).isDirectory();
    } catch (error) {
      await showFailureToast(error, { title: `Could not read ${basename(path) || path}` });
      return;
    }
    const folder = isFolder ? path : dirname(path);
    if (!folders.includes(folder)) folders.push(folder);
  }
  if (folders.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No folder selected",
      message: "Select a folder in Finder, then run Search in Selected Folder.",
    });
    return;
  }
  const scope = folders.map(inFolder).join("|");
  const text = (props.arguments.query ?? "").trim();
  await openTrawlerSearch(text ? `${scope} ${text}` : `${scope} `);
}
