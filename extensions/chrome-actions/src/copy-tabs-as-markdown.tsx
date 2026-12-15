import { closeMainWindow, showHUD } from "@raycast/api";
import { copyWindowTabsAsMarkdown } from "./actions/flows";

export default async function Command() {
  try {
    await closeMainWindow();
    await showHUD(await copyWindowTabsAsMarkdown());
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Could not copy tabs"}`);
  }
}
