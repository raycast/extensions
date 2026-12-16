import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openRecycleBin } from "./recycle-bin";

export default async function openInExplorer() {
  try {
    await openRecycleBin();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Recycle Bin" });
    return;
  }
  await closeMainWindow();
}
