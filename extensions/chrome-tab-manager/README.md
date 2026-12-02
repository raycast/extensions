# Chrome Tab Manager

Search, save, and tidy up Google Chrome tabs from Raycast, and search your Chrome bookmarks.

![Search for raycast, choose a tab from another window with the arrow keys, and press Return to switch to it](media/chrome-tab-manager-demo.gif)

## Commands

| Command | What it does |
| --- | --- |
| Search Chrome Tabs | Search open tabs across all windows and switch to one. Press `⌘K` to save or close the tab, its window, or the other tabs. |
| Search Chrome Bookmarks | Search bookmarks. If the page is already open, switch to that tab instead of opening a new one. |
| Save and Close Tabs | Save every tab in the front window, then close them. The window stays open with a new tab. |
| Search Saved Tabs | Reopen saved tabs one at a time, or a whole group in a new window. |
| Close Other Tabs | Close every tab except the active one in the front window. Closed tabs are saved, so you can undo it. |
| Close Duplicate Tabs | Close tabs with the same URL across all windows and keep one. URLs that differ only after `#` count as the same page. |

Assigning hotkeys to `Save and Close Tabs`, `Close Other Tabs`, and `Close Duplicate Tabs` lets you run them without opening Raycast.

## Saved Tabs

Saved tabs are stored locally in Raycast. They are not synced and are never sent anywhere.

## Permissions

- **Automation (required)**: On first run, macOS asks you to allow Raycast to control Google Chrome. If you denied it, open **System Settings → Privacy & Security → Automation** and enable **Google Chrome** under **Raycast**.
- **Full Disk Access (optional)**: Without it, `Search Chrome Bookmarks` shows bookmarks from the Chrome profile you are using now. To search every profile, press `⌘⇧A` in the command to open **System Settings → Privacy & Security → Full Disk Access**, turn on **Raycast**, then reload with `⌘R`.
