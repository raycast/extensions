import { getSelectedFinderItems, showHUD, showToast, Toast } from "@raycast/api";
import { COMPRESS_TOOL, describeFiles, FileKind, kindOf, runTool } from "./mightybench";
import { reportFailure } from "./report";

/** Compresses the selected videos, images and PDFs, each kind with its own tool and MightyBench's default settings. */
export default async function Command() {
  const files = await getSelectedFinderItems()
    .then((items) => items.map((i) => i.path))
    .catch(() => [] as string[]);
  if (files.length === 0) {
    await showHUD("Select videos, images or PDFs in Finder first");
    return;
  }

  const groups = new Map<string, string[]>();
  let skipped = 0;
  for (const file of files) {
    const tool = COMPRESS_TOOL[kindOf(file) as FileKind];
    if (!tool) {
      skipped += 1;
      continue;
    }
    groups.set(tool, [...(groups.get(tool) ?? []), file]);
  }
  if (groups.size === 0) {
    await showHUD("MightyBench compresses videos, images and PDFs");
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Compressing…",
    message: `${describeFiles(files.filter((f) => COMPRESS_TOOL[kindOf(f)]))} on your Mac`,
  });
  try {
    let before = 0;
    let after = 0;
    let done = 0;
    let failed = 0;
    for (const [tool, group] of groups) {
      const result = await runTool(tool, { files: group });
      done += result.outputs?.length ?? 0;
      failed += result.failures?.length ?? 0;
      // Only count runs MightyBench measured, so a skipped file doesn't skew the saving.
      if (result.inputBytes && result.outputBytes) {
        before += result.inputBytes;
        after += result.outputBytes;
      }
    }
    await toast.hide();
    const saved =
      failed === 0 && before > after && after > 0 ? `, ${Math.round((1 - after / before) * 100)}% smaller` : "";
    const extra = [failed ? `${failed} didn't work` : "", skipped ? `${skipped} skipped` : ""]
      .filter(Boolean)
      .join(", ");
    await showHUD(`Compressed ${done} ${done === 1 ? "file" : "files"}${saved}${extra ? ` (${extra})` : ""}`);
  } catch (error) {
    reportFailure(toast, "Compress", error);
  }
}
