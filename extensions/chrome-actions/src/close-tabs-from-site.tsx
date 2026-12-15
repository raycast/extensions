import { closeMainWindow, showHUD } from "@raycast/api";
import { closeTabsFromSite } from "./actions/flows";

export default async function Command() {
  try {
    await closeMainWindow();
    const message = await closeTabsFromSite();
    if (message) await showHUD(message);
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not close tabs"}`);
  }
}
