import { environment, getSelectedFinderItems, showHUD, showToast, Toast } from "@raycast/api";
import { basename } from "node:path";
import { cleanImage } from "./clean-image";

export default async function command() {
  let selection;
  try {
    selection = await getSelectedFinderItems();
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Open Finder and select one or more images" });
    return;
  }
  if (!selection.length) {
    await showHUD("Select PNG, JPEG, or WebP images in Finder");
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking image metadata…" });
  const saved: string[] = [];
  let unchanged = 0;
  let unsupported = 0;
  const failures: string[] = [];
  for (const { path } of selection) {
    toast.message = basename(path);
    try {
      const result = await cleanImage(environment.assetsPath, path);
      if (result.status === "saved") saved.push(basename(result.path));
      if (result.status === "unchanged") unchanged++;
      if (result.status === "unsupported") unsupported++;
    } catch (error) {
      failures.push(`${basename(path)} — ${error instanceof Error ? error.message : "Could not clean image"}`);
    }
  }

  const summary = [
    saved.length === 1 ? `Saved ${saved[0]}` : saved.length ? `Saved ${saved.length} cleaned copies` : "",
    unchanged ? `${unchanged} with no recognized AI metadata` : "",
    unsupported ? `${unsupported} unsupported` : "",
    failures.length ? `${failures.length} failed` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (failures.length) {
    toast.style = Toast.Style.Failure;
    toast.title = summary;
    toast.message = failures[0];
  } else {
    await toast.hide();
    await showHUD(summary);
  }
}
