<img src="assets/re-edge.png" width="96" alt="">

# Re-Edge

Your minimized Edge window, back from the deep — now a full Microsoft Edge power suite on Windows.

![Illustration: picking a tab brings a minimized Edge window back from the Windows taskbar](media/re-edge.png)

A Windows-native Raycast extension for Microsoft Edge (originally inspired by the [community Microsoft Edge extension](https://github.com/raycast/extensions/tree/main/extensions/microsoft-edge) by KartikKumarSahoo and contributors under the [MIT license](LICENSE)). Search open tabs, restore minimized windows straight to the tab you picked, silence noisy audio tabs, close duplicates, reopen closed tabs, open recent downloads, and browse history, bookmarks, collections, and workspaces.

![Illustration: 14 Edge commands including Mute Audio, Close Duplicates, Downloads and Closed Tabs, and Copy Markdown](media/re-edge-features.png)

<p>
  <img src="metadata/re-edge-1.png" alt="Search Tabs with Playing Audio and Minimized windows" width="49%">
  <img src="metadata/re-edge-2.png" alt="Search Downloads with File Explorer actions" width="49%">
</p>

## Commands

| Command | What it does |
| --- | --- |
| **Search Tabs** | Lists open tabs grouped by window (including minimized windows), floats audio-playing tabs to the top, restores minimized windows on select, and lets you mute (`Ctrl+M`), close (`Ctrl+W`), copy as Markdown (`Ctrl+Shift+C`), or open in InPrivate |
| **New Tab** | Opens a new tab or searches Google in Edge alongside your open tabs and recent history |
| **New InPrivate Window** | Launches a Microsoft Edge InPrivate window, optionally opening a URL or Google search |
| **Recently Closed Tabs** | Searches and reopens recently closed tabs from Edge session files |
| **Mute Playing Tabs** | Instantly mutes every Edge tab currently playing audio across all windows |
| **Close Duplicate Tabs** | Finds duplicate open tabs across Edge windows and closes the extras (preserving pinned and active tabs) |
| **Search History** | Searches Microsoft Edge history (titles and URLs) across profiles, grouped by date |
| **Search Bookmarks** | Searches Microsoft Edge bookmarks across profiles |
| **Search Downloads** | Searches Edge downloads, opens files directly, or reveals them in File Explorer |
| **Search Collections** | Searches Microsoft Edge collections across profiles |
| **Search Workspace** | Lists and launches Microsoft Edge Workspaces |
| **Copy Active Tab URL** | Copies the active tab's URL from the frontmost Edge window |
| **Copy Active Tab as Markdown** | Copies the active tab as `[Title](URL)` |
| **Copy All Open Tabs** | Copies all open tabs as a Markdown bullet list or plain URLs |

Supports **Microsoft Edge** (Stable), **Beta**, **Dev**, and **Canary** via extension preferences.

## Setup

You'll need Windows 10 or 11, [Raycast for Windows](https://www.raycast.com), and Node 22 or newer.

```powershell
npm install
npm run dev
```

Press `Ctrl+C` once it's built, and it stays installed in Raycast.

## How it works

Re-Edge's window and tab automation lives in [`assets/ReEdge.cs`](assets/ReEdge.cs). The first time you run a tab command, Raycast compiles it once with the C# compiler built into Windows (.NET Framework 4) using Windows UI Automation (`UIAutomationClient`) and caches the binary in the extension's support folder.

- **Fast tab discovery:** The helper walks only Edge's browser chrome and skips web page DOM trees, keeping tab listing snappy even with heavy tabs open.
- **URLs & favicons without debugging flags:** Re-Edge enriches background tabs with their URLs using Edge's local session files (`Sessions/Session_*`) and a read-only snapshot of Edge's `History` database — no `--remote-debugging-port` flags or browser extensions required.
- **Restoring minimized windows:** Picking a tab in a minimized window restores it (`SW_RESTORE`), brings it to the front, and selects the exact tab via UI Automation.

## Limits

- **Current-session closed tabs:** While Edge is running, Windows locks the active `Sessions/Tabs_*` file exclusively, so **Recently Closed Tabs** reads the most recent unlocked session files.
- **Brand-new tabs in minimized windows:** If a window was minimized before Edge flushed its session file, only its active tab title may be visible until the window is restored.
- **Virtual desktops:** Edge windows on other Windows virtual desktops are cloaked by Windows and aren't listed.
