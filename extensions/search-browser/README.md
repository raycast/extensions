# Search Browser

Control and search [Search Browser](https://searchbrowser.app/) (by Office Commun) directly from Raycast on macOS.

## Features

### Browse & Search

- **Search All** — Unified search across open tabs, iCloud tabs from other devices, pinned tabs, bookmarks, and browsing history, with a category filter, instant web search / URL fallback (normal or private tab), `⌘⇧P` to open any result in a Private Tab, `⌘⇧N` to start a New Private Tab, and `⌃X` to close open tabs.
- **Search Tabs** — Switch directly to open tabs across windows and spaces (falling back to your last saved session when Search isn't running), open any URL in a Private Tab (`⌘⇧P`), start a New Private Tab (`⌘⇧N`), close tabs via `⌘K` (`⌃X`), and browse pinned and iCloud synced tabs.
- **Close Tabs** — List all open tabs in Search Browser and press `Return` to close the selected tab right away in the background (requires Accessibility and Automation permissions; secondary or minimized windows fall back to briefly activating Search and returning to Raycast).
- **Search Bookmarks** — Search your saved bookmarks across folders with folder filtering, plus `⌘⇧P` to open any bookmark in a Private Tab and `⌘⇧N` to start a New Private Tab.
- **Search History** — Browse and search your browsing history grouped by date (_Today_, _Yesterday_, _This Week_, _This Month_, _Older_) with visit counts and timestamps, plus `⌘⇧P` to open in a Private Tab and `⌘⇧N` to start a New Private Tab.

### Quick Actions

- **Open URL** — Open a URL or web search in Search Browser in either a normal or Private (Incognito) tab (uses a clipboard URL if no argument is provided).
- **New Tab** — Open a new tab in Search Browser, optionally directly to a URL or search query.
- **New Window** — Create a new Search Browser window.
- **New Private Tab** — Open a new Private (Incognito / Safe) Tab in Search Browser, optionally directly to a URL or search query (searchable via `incognito`, `private`, `safe`, or `anonymous`).
- **Copy Current Tab URL** — Copy the URL of the active tab in Search Browser's frontmost browser window.
- **Reopen Closed Tab** — Reopen the most recently closed tab in Search Browser.

### Raycast AI Tools

Use `@search-browser` in Raycast AI to query open tabs, active tab, history, and bookmarks, or open an HTTP(S) URL with confirmation:

- `get-open-tabs`
- `get-focused-tab`
- `search-history`
- `search-bookmarks`
- `open-url` (supports optional `privateTab` mode for incognito / private browsing)

## Setup & Permissions

- **Automation Permission**: Reading live open tabs and the active tab uses Search Browser's built-in read-only AppleScript dictionary (`Search.sdef`), and opening URLs directly in a Private Tab uses it to confirm private mode before entering the address. Closing tabs and menu-driven actions also automate **System Events**. macOS will prompt once per app to allow Raycast (_System Settings → Privacy & Security → Automation_). Private tabs are never exposed by Search Browser.
- **Recommended Search Browser Settings (Fastest Tab Switching)**:
  In **Search → Settings → Browsing**:
  1. Turn off **Open links from other apps in a small window** (so URLs from Raycast open directly as a tab in your existing Search window).
  2. Turn on **Go to a tab that has the page** (enables instant native tab switching across all windows and spaces with zero Accessibility permission required).
- **Accessibility Permission**: Required for closing tabs (**Close Tabs** and the `⌃X` **Close Tab** action), menu-driven and private-tab actions (**New Tab** without query, **New Window**, **New Private Tab**, **Open in Private Tab**, **Reopen Closed Tab**), and fallback tab switching when _Go to a tab that has the page_ is disabled (_System Settings → Privacy & Security → Accessibility_). Note: menu-driven actions rely on Search Browser's English menu item labels.

## Privacy

- History, bookmarks, pinned tabs, spaces, and iCloud tabs are read directly from Search Browser's local JSON files in `~/Library/Application Support/Search/` and are never copied into Raycast's disk cache.
- Favicons are loaded from Search Browser's local icon cache (`~/Library/Application Support/Search/icons/`). Online favicon fetching is **disabled by default** and can be enabled in extension preferences.
- **Open URL** only reads the clipboard when it contains a valid URL, so copied text or passwords are never sent to a search engine.
