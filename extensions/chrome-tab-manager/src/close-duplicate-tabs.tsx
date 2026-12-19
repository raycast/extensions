import { showHUD } from "@raycast/api";
import { closeTabs, getFrontWindow, listTabs } from "./lib/chrome";
import { findDuplicates } from "./lib/duplicates";
import { plural } from "./lib/text";

export default async function Command() {
  try {
    const [{ tabs }, front] = await Promise.all([listTabs(), getFrontWindow()]);
    const duplicates = findDuplicates(tabs, front?.activeTabId);
    if (duplicates.length === 0) {
      await showHUD("No duplicate tabs");
      return;
    }
    const closed = await closeTabs(duplicates.map((tab) => tab.id));
    await showHUD(`Closed ${plural(closed, "duplicate tab")}`);
  } catch (error) {
    await showHUD(`Failed to close duplicates: ${error instanceof Error ? error.message : String(error)}`);
  }
}
