import { closeMainWindow, showHUD } from "@raycast/api";
import { toggleVerticalTabsSidebar } from "./actions/tab-actions";

export default async function Command() {
  try {
    await closeMainWindow();
    await toggleVerticalTabsSidebar();
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed to toggle vertical tabs sidebar"}`);
  }
}
