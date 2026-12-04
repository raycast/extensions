import { showToast, Toast } from "@raycast/api";
import { homedir } from "os";
import path from "path";
import { getComprestoApp, showNotInstalledToast, supportsRichOptions } from "./utils/checkInstall";
import { readClipboard } from "./utils/clipboard";
import { compressWithSavedOptions, showSentHUD } from "./utils/compressNow";

export default async function Command() {
  const app = await getComprestoApp();
  if (!app) {
    await showNotInstalledToast();
    return;
  }

  let content;
  try {
    content = await readClipboard();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not read the clipboard",
      message: error instanceof Error ? error.message : String(error),
    });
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
}
