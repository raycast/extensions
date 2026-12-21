import { open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { homedir } from "node:os";
import { join } from "node:path";
import { readUserSettings } from "./lib/sefirah";

export default async function OpenReceivedFiles() {
  const path = readUserSettings().ReceivedFilesPath || join(homedir(), "Downloads");
  try {
    await open(path);
    await showHUD("Opened received files");
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open folder" });
  }
}
