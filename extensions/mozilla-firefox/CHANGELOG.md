# Mozilla Firefox Changelog

## [Add LibreWolf support] - {PR_MERGE_DATE}

- Select LibreWolf in Firefox Application to search its bookmarks and history and open results in LibreWolf on macOS and Windows.

## [Missing Profile Database Fix] - 2026-11-22

- New Tab, Search History and Search Bookmarks no longer crash with "The database does not exist" when no Firefox `places.sqlite` is found. They show the Firefox not installed screen again (`@raycast/utils` 2.3.3 no longer throws while rendering)

## [Edit URL in Search Bar] - 2026-09-28

- Shift+Enter copies a result URL into the search bar (New Tab, Search History, and Search Bookmarks) so it can be edited before opening
- Pasting or typing a URL labels the first item Open URL (Enter opens it). In Search History and Search Bookmarks that row only appears when the text looks like a URL, so a normal query still opens the top match
- Bare localhost and IPv4 targets open over HTTP

## [Windows Launch Fixes] - 2026-09-21

- Added an Open in New Window action on Windows (New Tab, Search History, and Search Bookmarks) with Ctrl+Enter
- Empty destinations open `about:newtab` in the new window
- Opening URLs on Windows now finds Firefox under `%LOCALAPPDATA%` (per-user / non-Program Files installs)
- Windows never spawns an unverified `firefox.exe` from PATH; if no known install path exists, an actionable error is shown for every variant including Release

## [Live Bookmarks & Search Fixes] - 2026-09-12

- Search Bookmarks now reads live from `moz_bookmarks` in `places.sqlite` instead of the daily `bookmarkbackups` lz4 file, so new bookmarks show up immediately
- Search History hides redirect artifacts (`hidden = 0`) and entries that were never visited
- Search History and Search Bookmarks match the query against the URL as well as the title
- Fixed history entries being grouped under the wrong day when the UTC and local dates differ
- Tag assignments are excluded from Search Bookmarks, so tagged URLs no longer appear once per tag
- Search terms containing a single quote no longer break the SQL query, and `%` / `_` are matched literally instead of acting as wildcards
- Removed the built-in lz4 decoder and the "no bookmarks" error view, which are no longer needed

## [Windows Support] - 2026-09-09

- Added Windows support for all three commands: New Tab, Search History, Search Bookmarks
- Firefox profile directory is resolved from `%APPDATA%\Mozilla\Firefox\Profiles` on Windows
- URLs and new tabs are opened by spawning the Firefox executable directly via `child_process.spawn` on Windows
- All Firefox variants (Firefox, Firefox Nightly, Firefox ESR, Firefox Developer Edition) are supported on Windows via known install path detection with automatic fallback to PATH for release Firefox
- Non-release variants (Firefox Nightly, Firefox ESR, Firefox Developer Edition) no longer silently fall back to launching release Firefox when not detected at their known install location; an actionable error is shown instead
- "Install with Winget" action replaces "Install with Homebrew" when Firefox is not detected on Windows, with a longer timeout to accommodate the install

## [1.0.1] - 2026-04-23

### What's Changed

- Fixed Firefox not being detected when the profile directory uses a non-standard suffix (e.g. `.default`), or when the Profiles folder is missing

## [Major Refactor & Bug Fixes] - 2025-09-01

- **BREAKING**: Refactored all classes to functional components
- **NEW**: Added browser selection preference (Firefox, Firefox Nightly, Firefox ESR, Firefox Developer Edition)
- **FIXED**: Completely rewrote new-tab functionality using CLI commands instead of AppleScript
- **IMPROVED**: Replaced all AppleScript automation with reliable `open -a` CLI commands
- **REMOVED**: Eliminated `run-applescript` dependency for better performance and reliability
- **ENHANCED**: Simplified error handling and improved cross-browser compatibility

## [Fix for non-standard profile names] - 2024-08-06

- Fixes issue (#11920) by adding a new preference.

## [Added support for ESR profile] - 2024-06-17

- Added support for ESR profile.

## [Fix] - 2024-01-06

- Fixes issue (#9373) with search by browser history.

## [Add support to Firefox Nightly] - 2023-10-25

- Add support as a fallback for Mozilla Firefox Nightly when only this version exists.

## [Initial Version] - 2022-12-20

- Open new tabs in Mozilla Firefox
- Search and jump to currently open tabs in Mozilla Firefox Browser
- Search and open Mozilla Firefox tabs from search query based on browser history.
- Search and open Mozilla Firefox tabs from search query based on bookmarks.
- Add Search from Google, DuckDuckGo, Bing, Brave and Baidu
