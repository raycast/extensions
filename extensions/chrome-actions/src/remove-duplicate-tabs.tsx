import { closeMainWindow, showHUD } from "@raycast/api";
import { removeDuplicateTabs } from "./actions/tabs";

export default async function Command() {
  try {
    await closeMainWindow();
    const count = await removeDuplicateTabs();
    await showHUD(count === 0 ? "No duplicate tabs" : `Closed ${count} duplicate tab${count === 1 ? "" : "s"}`);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed to remove duplicate tabs"}`);
  }
}
