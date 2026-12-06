import { showHUD } from "@raycast/api";
import { ChromeTab, closeTabs, getFrontWindow, listTabs } from "./chrome";
import { saveGroup } from "./storage";
import { plural } from "./text";

/**
 * 全ウィンドウのタブを保管してから閉じる。
 * - keepActiveTab: 前面ウィンドウで開いているタブだけ残す
 * - そうでなければ、前面ウィンドウを新しいタブ 1 枚で残す（Chrome ごと閉じない）
 *
 * 保管はウィンドウごとに 1 グループ。Saved Tabs の「Open All in New Window」で元のウィンドウの形に戻せる
 */
export async function saveAndCloseTabs({ keepActiveTab }: { keepActiveTab: boolean }) {
  try {
    const [{ tabs, skippedWindowCount }, front] = await Promise.all([listTabs(), getFrontWindow()]);
    if (!front || tabs.length === 0) {
      await showHUD("No Chrome tabs open");
      return;
    }

    const targets = keepActiveTab ? tabs.filter((tab) => tab.id !== front.activeTabId) : tabs;
    if (targets.length === 0) {
      await showHUD("No other tabs");
      return;
    }

    // listTabs は前面のウィンドウから・左のタブから並んでいるので、その順でまとめる
    const byWindow = new Map<string, ChromeTab[]>();
    for (const tab of targets) byWindow.set(tab.windowId, [...(byWindow.get(tab.windowId) ?? []), tab]);
    let saved = 0;
    for (const windowTabs of byWindow.values()) saved += await saveGroup(windowTabs);

    // 保管できたあとで閉じる。保管に失敗したら何も閉じない
    const closed = await closeTabs(
      targets.map((tab) => tab.id),
      { keepWindowId: front.windowId },
    );
    // 読み取り中に変わり続けたウィンドウは対象に含めていない（閉じてもいない）
    const skipped = skippedWindowCount > 0 ? ` · ${plural(skippedWindowCount, "window")} skipped` : "";
    await showHUD(`Saved ${plural(saved, "tab")}, closed ${plural(closed, "tab")}${skipped}`);
  } catch (error) {
    await showHUD(`Failed to save tabs: ${error instanceof Error ? error.message : String(error)}`);
  }
}
