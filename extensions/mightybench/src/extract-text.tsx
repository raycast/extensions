import { Clipboard, getSelectedFinderItems, showHUD, showToast, Toast } from "@raycast/api";
import { describeFiles, kindOf, runTool } from "./mightybench";
import { reportFailure } from "./report";

/** Reads the text in the selected images and PDFs on the Mac, and copies it. */
export default async function Command() {
  const selected = await getSelectedFinderItems()
    .then((items) => items.map((i) => i.path))
    .catch(() => [] as string[]);
  const files = selected.filter((f) => ["image", "pdf"].includes(kindOf(f)));
  if (files.length === 0) {
    await showHUD(
      selected.length ? "Select images or PDFs to read their text" : "Select images or PDFs in Finder first",
    );
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Reading text…", message: describeFiles(files) });
  try {
    const result = await runTool("extract-text", { files });
    const text = result.text?.trim() ?? "";
    if (!text) {
      toast.style = Toast.Style.Failure;
      toast.title = "No text found";
      toast.message = result.failures?.[0]?.reason;
      return;
    }
    await Clipboard.copy(text);
    await toast.hide();
    const words = text.split(/\s+/).length;
    await showHUD(`Copied ${words} ${words === 1 ? "word" : "words"} from ${describeFiles(files)}`);
  } catch (error) {
    reportFailure(toast, "Extract Text", error);
  }
}
