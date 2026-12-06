import { ChromeTab } from "./chrome";

/** 末尾の # 以降だけ違う URL は同じページとみなす */
export function normalizeUrl(url: string) {
  const index = url.indexOf("#");
  return index === -1 ? url : url.slice(0, index);
}

/**
 * 閉じるタブを選ぶ。残すのは ① 前面ウィンドウのアクティブタブ ② 前面に近いウィンドウ ③ 左側のタブ の順。
 * tabs は listTabs と同じく、前面のウィンドウから・左のタブからの順で並んでいること
 */
export function findDuplicates(tabs: ChromeTab[], activeTabId?: string): ChromeTab[] {
  const ordered = [...tabs].sort((a, b) => Number(b.id === activeTabId) - Number(a.id === activeTabId));
  const seen = new Set<string>();
  const duplicates: ChromeTab[] = [];
  for (const tab of ordered) {
    const key = normalizeUrl(tab.url);
    if (seen.has(key)) duplicates.push(tab);
    else seen.add(key);
  }
  return duplicates;
}
