import { closeMainWindow, showHUD } from "@raycast/api";
import { openTabAsAppWindow } from "./actions/tab-actions";

export default async function Command() {
  try {
    await closeMainWindow();
    await openTabAsAppWindow();
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed to open tab as app window"}`);
  }
}
