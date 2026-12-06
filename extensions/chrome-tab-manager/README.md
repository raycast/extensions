# Chrome Tab Manager

Search, save, and tidy up Google Chrome tabs from Raycast, and search your Chrome bookmarks.

![Search for raycast, choose a tab from another window with the arrow keys, and press Return to switch to it](media/chrome-tab-manager-demo.gif)

## Features

- **Cross-Window Tab Search**: Quickly find any open Chrome tab across multiple windows.
- **Instant Switch**: Hit `↵` (Enter) to bring the tab and its window directly into focus.
- **Fast & Lightweight**: Built using macOS JavaScript for Automation (JXA) with optimized batch queries.
- **Search Filtering**: Filter by title or URL with space-separated keywords.
- **One List, Filtered by Type**: `Search Chrome` shows open tabs, saved tabs, and bookmarks together. Use the dropdown at the top right (`⌘P`) to narrow it to one type; the last choice is remembered.
- **Save Tabs for Later**: On an open tab, press `⌘K` → `Save and Close Window`; reopen them from the `Saved Tabs` filter (`⌘⇧T`).
- **Tidy Up**: `⌘K` → `Close Other Tabs` (closed tabs are saved), and the `Close Duplicate Tabs` command.
- **Save Everything at Once**: `Save and Close Other Tabs` keeps only the current tab; `Save and Close All Tabs` leaves one new tab. Both cover every Chrome window and save each window as its own group.
- **Bookmark Search**: The `Bookmarks` filter searches every Chrome profile and switches to the tab if it is already open.

## How to Use

1. Run the `Search Chrome` command in Raycast (assigning a hotkey is recommended).
2. Type to filter by title or URL. Pick `Open Tabs`, `Saved Tabs`, or `Bookmarks` from the dropdown to narrow the list.
3. Use `↑` / `↓` to choose an item, then press `↵` (Enter) to switch to it or open it.

## Saved Tabs

Saved tabs are stored locally in Raycast. They are not synced and are never sent anywhere.

## Permissions

- **Automation (required)**: On first run, macOS asks you to allow Raycast to control Google Chrome. If you denied it, open **System Settings → Privacy & Security → Automation** and enable **Google Chrome** under **Raycast**.
- **Full Disk Access (optional)**: Without it, the `Bookmarks` filter in `Search Chrome` shows bookmarks from the Chrome profile you are using now. To search every profile, press `⌘⇧A` in the command to open **System Settings → Privacy & Security → Full Disk Access**, turn on **Raycast**, then reload with `⌘R`.
