# Search Browser Changelog

## [Private / Incognito Tab Support] - {PR_MERGE_DATE}

- Enhanced **New Private Tab** with an optional URL or search query argument and discoverable keywords (`incognito`, `safe`, `safe tab`, `private`, `anonymous`).
- Added an optional **Tab Mode** (`Normal Tab` / `Private / Incognito Tab`) argument to **Open URL**.
- Added **Open in Private Tab** (`⌘⇧P`) and **New Private Tab** (`⌘⇧N`) actions across **Search All**, **Search Tabs**, **Search Bookmarks**, **Search History**, and **Close Tabs**, plus visible private web search / URL fallback rows and quick-action matching for `incognito` / `private` / `safe` queries.
- Added optional `privateTab` support to the `open-url` Raycast AI tool.

## [Close Tabs] - 2026-12-03

- Added **Close Tabs** command to list all open tabs in Search Browser and close selected tabs directly with `Return` in the background without leaving Raycast (with queued rapid closing).
- Added destructive **Close Tab** action (`⌃X`) for live open tabs in **Search All** and **Search Tabs**.

## [Initial Version] - 2026-12-02

- Added unified **Search All** command covering open tabs, iCloud tabs, pinned tabs, bookmarks, and browsing history.
- Added dedicated **Search Tabs**, **Search Bookmarks**, and **Search History** commands.
- Added quick actions: **Open URL**, **New Tab**, **New Window**, **New Private Tab**, **Copy Current Tab URL**, and **Reopen Closed Tab**.
- Added Raycast AI tools: `get-open-tabs`, `get-focused-tab`, `search-history`, `search-bookmarks`, and `open-url`.
