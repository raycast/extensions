import { closeMainWindow, showHUD } from "@raycast/api";
import { duplicateTab } from "./actions/tab-actions";

export default async function Command() {
  try {
    await closeMainWindow();
    await duplicateTab();
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed to duplicate tab"}`);
  }
}
