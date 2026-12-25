import {
  Toast,
  getSelectedFinderItems,
  showHUD,
  showToast,
} from "@raycast/api";
import { scrubPhotoFile } from "./lib/files";

export default async function StripExifCommand() {
  let selectedPaths: string[] = [];
  try {
    const items = await getSelectedFinderItems();
    selectedPaths = items.map((item) => item.path);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not read Finder selection",
      message: "Select one or more JPEG photos in Finder and run again.",
    });
    return;
  }

  if (selectedPaths.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No files selected in Finder",
      message: "Select one or more JPEG photos in Finder first.",
    });
    return;
  }

  let cleanedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const filePath of selectedPaths) {
    try {
      const outcome = scrubPhotoFile(filePath);
      if (outcome.status === "cleaned") {
        cleanedCount++;
      } else {
        skippedCount++;
      }
    } catch {
      failedCount++;
    }
  }

  if (cleanedCount === 0) {
    const parts: string[] = [];
    if (skippedCount > 0)
      parts.push(`${skippedCount} unsupported/non-JPEG skipped`);
    if (failedCount > 0) parts.push(`${failedCount} failed`);
    await showToast({
      style: Toast.Style.Failure,
      title: "No JPEG photos cleaned",
      message: `${parts.join(" · ")}. Lossless scrubbing supports JPEG files.`,
    });
    return;
  }

  const extra: string[] = [];
  if (skippedCount > 0) extra.push(`Skipped ${skippedCount} non-JPEG`);
  if (failedCount > 0) extra.push(`${failedCount} failed`);

  const suffix = extra.length > 0 ? ` · ${extra.join(" · ")}` : "";
  await showHUD(
    `Cleaned ${cleanedCount} photo(s) offline${suffix} · Originals untouched`,
  );
}
