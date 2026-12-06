import { showHUD } from "@raycast/api";
import { closeTabs, getFrontWindow } from "./lib/chrome";
import { saveGroup } from "./lib/storage";
import { plural } from "./lib/text";

export default async function Command() {
  try {
    const window = await getFrontWindow();
    if (!window) {
      await showHUD("No Chrome window is open");
      return;
    }
    const others = window.tabs.filter((tab) => tab.id !== window.activeTabId);
    if (others.length === 0) {
      await showHUD("No other tabs");
      return;
    }
    // 間違えて実行しても Saved Tabs から戻せるよう、閉じる前に保管する
    await saveGroup(others);
    const closed = await closeTabs(others.map((tab) => tab.id));
    await showHUD(`Closed ${plural(closed, "tab")} (saved)`);
  } catch (error) {
    await showHUD(`Failed to close tabs: ${error instanceof Error ? error.message : String(error)}`);
  }
}
