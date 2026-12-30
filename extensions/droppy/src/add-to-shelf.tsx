import { getSelectedFinderItems, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openDroppyLink } from "./lib/droppy";
import { showDroppyFailure } from "./lib/feedback";
import { plural } from "./lib/format";

/** The paths selected in the frontmost Finder window, or none when Finder is not in front. */
export async function selectedFinderPaths(): Promise<string[]> {
  try {
    const items = await getSelectedFinderItems();
    return items.map((item) => item.path);
  } catch {
    return [];
  }
}

export async function showNoSelectionToast() {
  await showFailureToast("No files are selected in Finder.", {
    title: "Select files in Finder first",
    message: "Then run this command again.",
  });
}

/**
 * Adds files with a `droppy://add` link, the way Alfred and Shortcuts do, so
 * it works without any MCP permission. `basket` is Droppy's API name for the
 * floating File Tray.
 */
export async function addPathsToDroppy(paths: string[], target: "shelf" | "basket") {
  await openDroppyLink("add", { target, path: paths });
}

export async function addSelectionTo(target: "shelf" | "basket") {
  const paths = await selectedFinderPaths();
  if (paths.length === 0) {
    await showNoSelectionToast();
    return;
  }
  try {
    await addPathsToDroppy(paths, target);
    await showHUD(`Added ${plural(paths.length, "file")} to ${target === "shelf" ? "the shelf" : "the File Tray"}`);
  } catch (error) {
    await showDroppyFailure(error);
  }
}

export default async function Command() {
  await addSelectionTo("shelf");
}
