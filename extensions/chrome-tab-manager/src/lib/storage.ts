import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

export type SavedTab = { id: string; title: string; url: string };
export type SavedGroup = { id: string; savedAt: number; tabs: SavedTab[] };

const KEY = "saved-groups";

// 空の新しいタブは保管しても意味がないので外す
const SKIP_URLS = new Set(["chrome://newtab/", "about:blank"]);

/** 新しい順に返す */
export async function getGroups(): Promise<SavedGroup[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  return raw ? JSON.parse(raw) : [];
}

async function setGroups(groups: SavedGroup[]) {
  await LocalStorage.setItem(KEY, JSON.stringify(groups));
}

/** 保管したタブの数を返す */
export async function saveGroup(tabs: { title: string; url: string }[]): Promise<number> {
  const saved = tabs
    .filter((tab) => !SKIP_URLS.has(tab.url))
    .map((tab) => ({ id: randomUUID(), title: tab.title, url: tab.url }));
  if (saved.length === 0) return 0;
  const groups = await getGroups();
  await setGroups([{ id: randomUUID(), savedAt: Date.now(), tabs: saved }, ...groups]);
  return saved.length;
}

export async function removeTab(groupId: string, tabId: string) {
  const groups = await getGroups();
  const next = groups
    .map((group) => (group.id === groupId ? { ...group, tabs: group.tabs.filter((tab) => tab.id !== tabId) } : group))
    .filter((group) => group.tabs.length > 0);
  await setGroups(next);
}

export async function removeGroup(groupId: string) {
  const groups = await getGroups();
  await setGroups(groups.filter((group) => group.id !== groupId));
}
