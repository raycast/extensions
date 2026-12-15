import { closeMainWindow, showHUD } from "@raycast/api";
import { pinOrUnpinTab } from "./actions/tab-actions";

export default async function Command() {
  try {
    await closeMainWindow();
    await pinOrUnpinTab();
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed to pin or unpin tab"}`);
  }
}
