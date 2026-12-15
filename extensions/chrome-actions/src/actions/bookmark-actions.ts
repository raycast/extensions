import { clickMenuItemOrThrow } from "./tab-actions";

export async function bookmarkThisTab() {
  await clickMenuItemOrThrow("Bookmark This Tab", {
    menu: "Bookmarks",
    keyEquivalent: { char: "D", modifiers: 0 },
  });
}

export async function bookmarkAllTabs() {
  await clickMenuItemOrThrow("Bookmark All Tabs", {
    menu: "Bookmarks",
    keyEquivalent: { char: "D", modifiers: 1 },
  });
}

export async function openBookmarkManager() {
  await clickMenuItemOrThrow("Open Bookmarks Manager", {
    menu: "Bookmarks",
    keyEquivalent: { char: "B", modifiers: 2 },
  });
}
