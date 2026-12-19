<img src="media/re-edge-icon.png" width="96" alt="">

# Re-Edge

Your minimized Edge window, back from the deep — plus everyday Microsoft Edge controls on Windows.

![Illustration: picking a tab brings a minimized Edge window back from the Windows taskbar](media/re-edge.png)

Search open Microsoft Edge tabs, bring minimized windows back to the front right on the tab you picked, mute noisy audio tabs, clean up confirmed duplicates, reopen recently closed tabs, open downloads, and search history, bookmarks, collections, and workspaces across profiles. Originally inspired by the [community Microsoft Edge extension](https://github.com/raycast/extensions/tree/main/extensions/microsoft-edge) by KartikKumarSahoo and contributors under the [MIT license](https://github.com/raycast/extensions/blob/main/LICENSE).

![Illustration: 14 Edge commands including Mute Audio, Close Duplicates, Downloads and Closed Tabs, and Copy Markdown](media/re-edge-features.png)

## Commands

| Command | What it does |
| --- | --- |
| **Search Tabs** | Lists open tabs grouped by window (including minimized windows), floats audio-playing tabs to the top, restores minimized windows on select, and lets you copy URLs/Markdown, mute (`Ctrl+M`), close (`Ctrl+W`), or open in InPrivate |
| **New Tab** | Opens a new tab or searches Google in Edge alongside your open tabs and recent history |
| **New InPrivate Window** | Launches a Microsoft Edge InPrivate window, optionally opening a URL or Google search |
| **Recently Closed Tabs** | Searches and reopens recently closed tabs from Edge session files |
| **Mute Playing Tabs** | Mutes every Edge tab currently playing audio across open windows |
| **Close Duplicate Tabs** | Closes confirmed duplicate open tabs across Edge windows while keeping pinned and active tabs |
| **Search History** | Searches Microsoft Edge history (titles and URLs) across profiles, grouped by date |
| **Search Bookmarks** | Searches Microsoft Edge bookmarks across profiles |
| **Search Downloads** | Searches Edge downloads, opens files directly, or reveals them in File Explorer |
| **Search Collections** | Searches Microsoft Edge collections across profiles |
| **Search Workspace** | Lists and launches Microsoft Edge Workspaces |
| **Copy Active Tab URL** | Copies the active tab's URL from the frontmost Edge window |
| **Copy Active Tab as Markdown** | Copies the active tab as `[Title](URL)` |
| **Copy All Open Tabs** | Copies all open tabs as a Markdown bullet list or plain URLs |

## Requirements & Configuration

- **Windows 10 or 11** with **Microsoft Edge** installed (Stable, Beta, Dev, or Canary — selectable in extension preferences).
- No browser extension or remote-debugging launch flags are required.
- Use **Open Tab in Profile** in preferences to choose whether links open in the topmost Edge window, the currently selected profile dropdown, or the original profile an item came from.

## Notes & Limits

- **Current-session closed tabs:** While Edge is running, Windows locks the active `Sessions/Tabs_*` file exclusively, so **Recently Closed Tabs** reads the most recent unlocked session files.
- **Confirmed duplicates only:** **Close Duplicate Tabs** only closes tabs whose live URL has been confirmed (never guessed background URLs, pinned tabs, or active tabs).
- **Virtual desktops:** Edge windows on other Windows virtual desktops are cloaked by Windows and aren't listed.
