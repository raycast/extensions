import { runAppleScript } from "@raycast/utils";

export type ChromeTab = {
  id: string;
  title: string;
  url: string;
  /** 前面から数えたウィンドウの番号（1 始まり） */
  windowNumber: number;
  windowId: string;
};

export type TabList = {
  tabs: ChromeTab[];
  /** 読み取り中にタブが変わり続けて、結果に含められなかったウィンドウの数 */
  skippedWindowCount: number;
};

// タイトルにどんな文字が入っていても崩れないよう、JXA で書いて JSON で受け取る。
// タブごとに問い合わせると数百タブで遅いので、ウィンドウ単位でまとめて取得する。
// 取得中にタブの移動や閉じる操作があっても ID とタイトル/URL の対応がずれないよう、前後で ID の一貫性を検証する
const LIST_TABS = `
function run() {
  const chrome = Application("Google Chrome");
  if (!chrome.running()) return JSON.stringify({ tabs: [], skippedWindowCount: 0 });
  const results = [];
  let skippedWindowCount = 0;
  const windows = chrome.windows();
  for (let index = 0; index < windows.length; index++) {
    const window = windows[index];
    const windowNumber = index + 1;
    let windowTabs = null;
    let windowId;
    try {
      windowId = String(window.id());
    } catch (error) {
      skippedWindowCount++;
      continue;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      // 読み取り中にウィンドウが閉じられてもエラーになるので、他のウィンドウの結果は残す
      try {
        const initialIds = window.tabs.id().map(String);
        const titles = window.tabs.title();
        const urls = window.tabs.url();
        const verifyIds = window.tabs.id().map(String);
        if (
          initialIds.length === titles.length &&
          initialIds.length === urls.length &&
          initialIds.length === verifyIds.length &&
          initialIds.every((id, i) => id === verifyIds[i])
        ) {
          windowTabs = initialIds.map((id, i) => ({
            id: id,
            title: titles[i],
            url: urls[i],
            windowNumber: windowNumber,
            windowId: windowId,
          }));
          break;
        }
      } catch (error) {
        continue;
      }
    }
    if (windowTabs) {
      results.push(...windowTabs);
    } else {
      skippedWindowCount++;
    }
  }
  return JSON.stringify({ tabs: results, skippedWindowCount: skippedWindowCount });
}
`;

// タブは別のウィンドウへ移動できるので、ID で全ウィンドウから探す。
// 位置で選ぶので、選んだあとに ID が合っているか確かめ、ずれていたら探し直す
const ACTIVATE_TAB = `
function run(argv) {
  const chrome = Application("Google Chrome");
  for (let attempt = 0; attempt < 3; attempt++) {
    let found = false;
    for (const window of chrome.windows()) {
      let index;
      try {
        index = window.tabs.id().map(String).indexOf(argv[0]);
      } catch (error) {
        continue;
      }
      if (index === -1) continue;
      found = true;
      window.activeTabIndex = index + 1;
      if (String(window.activeTab.id()) !== argv[0]) break;
      window.minimized = false;
      window.index = 1;
      chrome.activate();
      return;
    }
    if (!found) break;
  }
  throw new Error("Tab not found (it may have been closed or moved)");
}
`;

export async function listTabs(): Promise<TabList> {
  return JSON.parse(await runAppleScript(LIST_TABS, { language: "JavaScript" }));
}

export async function activateTab(id: string): Promise<void> {
  await runAppleScript(ACTIVATE_TAB, [id], { language: "JavaScript" });
}

export type FrontWindow = {
  windowId: string;
  activeTabId: string;
  tabs: ChromeTab[];
};

// 前面ウィンドウのタブだけを取る。LIST_TABS と同じく前後で ID がそろっているか確かめる
const FRONT_WINDOW = `
function run() {
  const chrome = Application("Google Chrome");
  if (!chrome.running() || chrome.windows.length === 0) return JSON.stringify(null);
  const window = chrome.windows[0];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const initialIds = window.tabs.id().map(String);
      const titles = window.tabs.title();
      const urls = window.tabs.url();
      const activeTabId = String(window.activeTab.id());
      const verifyIds = window.tabs.id().map(String);
      if (
        initialIds.length === titles.length &&
        initialIds.length === urls.length &&
        initialIds.every((id, i) => id === verifyIds[i])
      ) {
        return JSON.stringify({
          windowId: String(window.id()),
          activeTabId: activeTabId,
          tabs: initialIds.map((id, i) => ({
            id: id,
            title: titles[i],
            url: urls[i],
            windowNumber: 1,
            windowId: String(window.id()),
          })),
        });
      }
    } catch (error) {
      continue;
    }
  }
  throw new Error("The front window kept changing while loading");
}
`;

// 閉じる対象は ID で決めるので、取得後にタブが動いてもほかのタブは閉じない。
// keepWindowId のウィンドウが空になる場合は、先に新しいタブを 1 枚足してウィンドウを残す
const CLOSE_TABS = `
function run(argv) {
  const input = JSON.parse(argv[0]);
  const targets = new Set(input.ids);
  const chrome = Application("Google Chrome");
  let closed = 0;
  for (const window of chrome.windows()) {
    let tabIds;
    try {
      tabIds = window.tabs.id().map(String);
    } catch (error) {
      continue;
    }
    const closing = tabIds.filter((id) => targets.has(id));
    if (closing.length === 0) continue;
    if (input.keepWindowId && String(window.id()) === input.keepWindowId && closing.length === tabIds.length) {
      window.tabs.push(chrome.Tab());
    }
    for (const id of closing.reverse()) {
      try {
        window.tabs.byId(id).close();
        closed++;
      } catch (error) {
        // すでに閉じられていたら飛ばす
      }
    }
  }
  return JSON.stringify(closed);
}
`;

const OPEN_IN_NEW_WINDOW = `
function run(argv) {
  const urls = JSON.parse(argv[0]);
  const chrome = Application("Google Chrome");
  const window = chrome.Window().make();
  window.activeTab.url = urls[0];
  for (const url of urls.slice(1)) {
    window.tabs.push(chrome.Tab({ url: url }));
  }
  chrome.activate();
}
`;

export async function getFrontWindow(): Promise<FrontWindow | null> {
  return JSON.parse(await runAppleScript(FRONT_WINDOW, { language: "JavaScript" }));
}

/** 閉じられたタブの数を返す */
export async function closeTabs(ids: string[], options: { keepWindowId?: string } = {}): Promise<number> {
  if (ids.length === 0) return 0;
  const input = JSON.stringify({ ids, keepWindowId: options.keepWindowId ?? null });
  return JSON.parse(await runAppleScript(CLOSE_TABS, [input], { language: "JavaScript" }));
}

export async function openInNewWindow(urls: string[]): Promise<void> {
  if (urls.length === 0) return;
  await runAppleScript(OPEN_IN_NEW_WINDOW, [JSON.stringify(urls)], { language: "JavaScript" });
}
