import { getSelectedFinderItems, LaunchProps, showToast, Toast } from "@raycast/api";
import { statSync } from "node:fs";
import { dirname } from "node:path";
import { inFolder, openTrawlerSearch } from "./trawler";

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export default async function Command(props: LaunchProps<{ arguments: Arguments.SearchInSelectedFolder }>) {
  let selected: string[] = [];
  try {
    selected = (await getSelectedFinderItems()).map((item) => item.path.replace(/\/$/, ""));
  } catch {
    // Finder isn't the app in front, or nothing is selected.
  }
  // A selected file stands for the folder it's in. Several folders are searched together.
  const folders = [...new Set(selected.map((path) => (isFolder(path) ? path : dirname(path))))];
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
