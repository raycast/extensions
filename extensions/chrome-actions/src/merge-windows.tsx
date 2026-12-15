import { closeMainWindow, showHUD } from "@raycast/api";
import { mergeWindows } from "./actions/flows";

export default async function Command() {
  try {
    await closeMainWindow();
    const message = await mergeWindows();
    if (message) await showHUD(message);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not merge windows"}`);
  }
}
