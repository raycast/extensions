# Safari Changelog

## [Add Clipboard URL to Reading List] - {PR_MERGE_DATE}

- Save a copied web address to Safari’s Reading List without opening a tab.
- Preserve encoded characters in links saved through Raycast AI.

## [Copy All Tab URLs] - 2026-12-11

- Add a `Copy All Tab URLs to Clipboard` command that copies the URLs of all tabs in the current window, one per line.
- Add a `Copy All Tabs as Links to Clipboard` command that copies all tabs in the current window as a Markdown list of links.

## [Improve README] - 2026-12-11

- Rewrite the README to explain what each command does.

## [Duplicate Tab] - 2026-10-16

- Add a `Duplicate Tab` command that opens a copy of the current Safari tab next to it ([#30541](https://github.com/raycast/extensions/issues/30541)).

## [Contributors] - 2026-10-10

- Added Berenger to the contributors, for the AI tools improvements.

## [AI Tools Improvements] - 2026-10-10

- Added the `select-tab` AI tool, which switches to a tab by window and index and brings its window to the front.
- `search-history`, `search-bookmarks` and `search-reading-list` return 50 results by default, up to 100 with `searchLimit`, and report `truncated` when more matches exist. `searchText` is now optional.
- `search-history`, `search-bookmarks` and `search-reading-list` explain how to grant Full Disk Access when Raycast cannot read Safari's data.
- `open-url` accepts bare hosts with a port (`example.com:8080`), local addresses (`localhost:3000`, `[::1]:3000`) and intranet URLs with an explicit scheme (`http://intranet/`), and rejects other schemes. It returns the new tab that shows the page, with `verified: true` only when exactly one new tab appeared (found by comparing Safari's tabs before and after opening) and it shows the requested site. An existing tab on the same site is never reported as the new one: if any window can't be read, or if the change is ambiguous (several new tabs, or a new tab with the same URL as its neighbour), the result is `verified: false` with a reason, including when the new tab has no address yet.
- `close-tab` asks for confirmation with the tab's title and URL, then closes exactly that tab. It fails without closing anything when the tab does not exist, when it moved or changed page after the confirmation, or when there is no matching confirmation for the call.
- `get-tab-contents` returns at most 20,000 characters by default, up to 50,000 with `maxLength`, and reports `truncated` when the page is longer. It waits up to 5 seconds for a loading page while reading exactly the same tab, and fails clearly when the page has no text, the tab does not exist, or the tab changed page during the wait. The returned window position is read at the end of the wait.
- Fixed `get-focused-tab` returning malformed values (comma-padded title and URL, no tab index). It now returns the window's position (1 for the front window) instead of Safari's internal window ID, matching the other tools. Tab titles and URLs are read as JSON, so titles containing separators such as `:::` are returned intact.
- Moved the AI evals from `package.json` to `ai.yaml`, fixed the three that could not pass, and added AI instructions and evals covering all 10 tools.

## [New Command] - 2026-09-17

- Add a `New Private Window` command that opens a new private window of the selected Safari browser. Requires Accessibility access for Raycast, as the window is opened through Safari's File menu.

## [New Command] - 2026-09-16

- Add `Reopen Last Session` command to relaunch Safari and reopen all windows from the last session — for when you accidentally hit ⌘Q. Requires Accessibility access for Raycast, as the session is restored through Safari's History menu.

## [New Command] - 2026-09-09

- Add a `New Window` command that opens a new window of the selected Safari browser.

## [Fix] - 2026-08-12

- Handle large Safari bookmark libraries without parser limit errors.

## [Fix] - 2026-08-12

- Restore fast, complete local tab loading while preserving tabs with empty titles or URLs.
- Avoid querying iCloud tabs when they are disabled.
- Handle `blob:` tab favicons without invalid URL errors.

## [New Command] - 2026-07-24

- Add `Search Tabs, Bookmarks and History` command to search open tabs, bookmarks and history in one place.
- Replace `pinyin` with the much lighter `pinyin-pro` to fix commands crashing against the extension memory limit (bundle size reduced from ~28 MB to ~6 MB per command).

## [Bugfix] - 2026-05-22

- Clarify the Full Disk Access requirement when Safari history cannot be opened.

## [Fix] - 2026-05-06

- Fix `Search History` command failing with `no such column: "%...%"` by using single-quoted string literals for search terms in the SQL query.

## [Fix] - 2026-04-28

- Fix `Search History` command failing with `no such column: "unixepoch"` by using single-quoted string literals in the SQL query.

## [Performance] - 2026-01-12

- Significantly improved `Search Tabs` loading speed by replacing JXA with native Swift ScriptingBridge (˜4x faster load). 

## [Update] - 2025-06-19

- Fixes for `Search Tabs` command:
  - allows the components that display the tab list to re-render when device data changes.
  - allows the obtention of the local tabs even when the `areRemoteTabsUsed` ("iCloud devices" option) is set to `false`.

## [Update] - 2025-05-19

- Added a command to close all other tabs, leaving the current tab open.

## [Update] - 2025-03-18

- Fix for `Copy Title as Link to Clipboard` command: Prevent profile or tab group name being added to the start of the page title

## [Update] - 2025-03-05

- Added a fuzzy search option that can be enabled/disabled via preferences
- Improved search to match terms anywhere within bookmarks and other items

## [Update] - 2025-03-01

### New Tab Management Tools

- Added new AI tools for Safari tab management:
  - `get-all-tabs`: View all open tabs across all Safari windows
  - `get-tab-contents`: Retrieve text or HTML content from specific tabs
  - `close-tab`: Close specific tabs or the currently active tab
  - `get-focused-tab`: Get information about the currently active tab

## [Chore: Moved contributor to past contributors list] - 2025-02-27

## [Update] - 2025-02-21

AI Tools to;

- Search Bookmarks
- Search History
- Search Reading List
- Add to Reading List
- Open (in Safari)

## [Update] - 2025-02-14

- Added a preference to enable pinyin search for Chinese characters.

## [Update] - 2025-02-12

- Add an action to set the color of a bookmark tag.

## [Chore: Moved contributor to past contributors list] - 2025-01-15

## [Update] - 2025-01-12

- Adds a preference to "Copy Title as Link to Clipboard" command to clean up titles with AI.

## [Update] - 2025-01-07

- Adds a "Copy Title as Link to Clipboard" command to copy the current Safari tab in Markdown format.

## [Update] - 2025-01-06

- Adds a "Copy to Clipboard" command to copy the current Safari tab url.

## [Chore: Renamed title in Dropdown] - 2024-12-20

## [Improve] - 2024-12-13

- Add a preference for `Search Reading List` to hide items that have already been read.

## [Update] - 2024-12-03

- Added `pinyin` support for searching tab
- improved:
  - Added cache for formatted string
  - Reduced re-render times for `CloudTabs`

## [Improve] 2024-09-27

- Adds a preference to select between different fallback search types for the `Search Tabs` command.

## [Improve] - 2024-09-11

- Changed the behavior of the `Add to Reading List` command to add the current tab to the Reading List.

## [Improve] - 2024-08-09

- Changed fuzzy search weights

## [Fix] - 2024-07-26

- Fixed bug with fuzzy search and undefined `device.tabs`

## [Update] - 2024-07-25

- The default search has been changed to a fuzzy search. Refactored some code.

## [Update] - 2024-04-18

- Adds a preference to skip browsing iCloud tabs

## [Fix] - 2023-12-20

- Fix the title of ReadingListNonSync may possibly be null

## [Update] - 2023-04-24

- Adds a "Search Bookmarks" command to search all non-reading list bookmarks.

## [Update] - 2022-12-05

- Updated extension for faster performance
- Fixed flickering while fetching data
