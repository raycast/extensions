import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

export type SavedTab = { id: string; title: string; url: string };
export type SavedGroup = { id: string; savedAt: number; tabs: SavedTab[] };

// グループごとに別のキーへ保存する。1 つの配列にまとめると、書き込みが重なったときに
// 後の書き込みが先の変更を消してしまう
const PREFIX = "group:";
// 以前の形式（全グループを 1 つの配列で保存）
const LEGACY_KEY = "saved-groups";

// 空の新しいタブは保管しても意味がないので外す
const SKIP_URLS = new Set(["chrome://newtab/", "about:blank"]);

async function migrateLegacy() {
  const raw = await LocalStorage.getItem<string>(LEGACY_KEY);
  if (!raw) return;
  const groups: SavedGroup[] = JSON.parse(raw);
  for (const group of groups) await LocalStorage.setItem(PREFIX + group.id, JSON.stringify(group));
  await LocalStorage.removeItem(LEGACY_KEY);
}

/** 新しい順に返す */
export async function getGroups(): Promise<SavedGroup[]> {
  await migrateLegacy();
  const items = await LocalStorage.allItems<Record<string, string>>();
  const groups: SavedGroup[] = [];
  for (const [key, value] of Object.entries(items)) {
    if (!key.startsWith(PREFIX)) continue;
    try {
      groups.push(JSON.parse(value));
    } catch {
      // 壊れた 1 件のために、ほかのグループまで見えなくしない
    }
  }
  return groups.sort((a, b) => b.savedAt - a.savedAt);
}

/** 保管したタブの数を返す */
export async function saveGroup(tabs: { title: string; url: string }[]): Promise<number> {
  const saved = tabs
    .filter((tab) => !SKIP_URLS.has(tab.url))
    .map((tab) => ({ id: randomUUID(), title: tab.title, url: tab.url }));
  if (saved.length === 0) return 0;
  const group: SavedGroup = { id: randomUUID(), savedAt: Date.now(), tabs: saved };
  await LocalStorage.setItem(PREFIX + group.id, JSON.stringify(group));
  return saved.length;
}

export async function removeTab(groupId: string, tabId: string) {
  const raw = await LocalStorage.getItem<string>(PREFIX + groupId);
  if (!raw) return;
  const group: SavedGroup = JSON.parse(raw);
  const tabs = group.tabs.filter((tab) => tab.id !== tabId);
  if (tabs.length === 0) await LocalStorage.removeItem(PREFIX + groupId);
  else await LocalStorage.setItem(PREFIX + groupId, JSON.stringify({ ...group, tabs }));
}

export async function removeGroup(groupId: string) {
  await LocalStorage.removeItem(PREFIX + groupId);
}
