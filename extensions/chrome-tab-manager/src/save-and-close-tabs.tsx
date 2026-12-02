import { showHUD } from "@raycast/api";
import { closeTabs, getFrontWindow } from "./lib/chrome";
import { saveGroup } from "./lib/storage";
import { plural } from "./lib/text";

export default async function Command() {
  try {
    const window = await getFrontWindow();
    if (!window || window.tabs.length === 0) {
      await showHUD("No Chrome window is open");
      return;
    }
    // 保管が終わってから閉じる。保管で失敗したら 1 枚も閉じない
    const saved = await saveGroup(window.tabs);
    await closeTabs(
      window.tabs.map((tab) => tab.id),
      { keepWindowId: window.windowId },
    );
    await showHUD(saved > 0 ? `Saved ${plural(saved, "tab")}` : "Nothing to save");
  } catch (error) {
    await showHUD(`Failed to save tabs: ${error instanceof Error ? error.message : String(error)}`);
  }
}
