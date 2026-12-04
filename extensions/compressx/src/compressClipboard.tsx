import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { homedir } from "os";
import path from "path";
import { ComprestoApp, getComprestoApp, showNotInstalledToast, supportsRichOptions } from "./utils/checkInstall";
import { ClipboardContent, readClipboard } from "./utils/clipboard";
import { compressWithSavedOptions, showSentHUD } from "./utils/compressNow";

const compressContent = async (app: ComprestoApp, content: Exclude<ClipboardContent, { kind: "empty" }>) => {
  // A recent Compresto puts the compressed files back on the clipboard when it finishes.
  const copiesBack = supportsRichOptions(app);

  if (content.kind === "files") {
    const result = await compressWithSavedOptions(app, content.paths, { copyToClipboard: copiesBack });
    if (result) await showSentHUD(result, copiesBack ? ". The results will be copied to the clipboard" : "");
    return;
  }

  // Copied image data was saved to the extension's support folder. Keep the compressed copy next to it when it
  // goes back on the clipboard, otherwise save it somewhere the user will find it.
  const downloads = path.join(homedir(), "Downloads");
  const result = await compressWithSavedOptions(
    app,
    [content.path],
    { copyToClipboard: copiesBack },
    { outputFolder: copiesBack ? "" : downloads },
  );
  if (result) {
    await showSentHUD(result, copiesBack ? ". The result will be copied to the clipboard" : ". Saving to Downloads");
  }
};

export default async function Command() {
  try {
    const app = await getComprestoApp();
    if (!app) {
      await showNotInstalledToast();
      return;
    }

    let content: ClipboardContent;
    try {
      content = await readClipboard();
    } catch (error) {
      await showFailureToast(error, { title: "Could not read the clipboard" });
      return;
    }

    if (content.kind === "empty") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Nothing to compress",
        message: "Copy files in Finder, or copy an image, first",
      });
      return;
    }

    await compressContent(app, content);
  } catch (error) {
    await showFailureToast(error, { title: "Could not compress the clipboard" });
  }
}
