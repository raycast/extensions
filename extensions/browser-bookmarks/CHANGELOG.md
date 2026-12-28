# Browser Bookmarks Changelog

## [Custom Favicon Service] - {PR_MERGE_DATE}

- Optionally use a Besticon-compatible service. Enabling it sends complete public bookmark URLs to that service. The default remains unchanged.

## [Open in Another Browser] - 2026-12-22

- Added a `Secondary Browser` preference and an `Open in <Browser>` action (`⌥` + `↵`) to open a bookmark in a second browser ([#23662](https://github.com/raycast/extensions/issues/23662))
- Added an `Open with…` submenu (`⌘` + `⇧` + `↵`) to open a bookmark in any installed browser

## [Fix Missing Zen Bookmarks] - 2026-12-22

- Fixed missing bookmarks when searching while Zen is open

## [Literal Bookmark Search] - 2026-12-20

- Added a `Literal` option to `Search Strictness` for case-insensitive substring matching with exact titles first ([#10584](https://github.com/raycast/extensions/issues/10584)).

## [Support for Orion] - 2026-12-11

- Added bookmark and profile support for Orion and Orion RC on macOS

## [Faster Search with Many Bookmarks] - 2026-12-07

- Stopped rebuilding, re-sorting and re-caching every bookmark on each keystroke, which made searching slow with many bookmarks (#11833)
- Cached only the bookmark lists instead of the whole Chrome, Safari and Arc bookmark files, reducing memory use with large bookmark collections (#6810, #23582)

## [Fix Keyboard Shortcuts on Windows] - 2026-11-24

- Fix the Select Profile, Select Browsers, Create Quicklink and Refresh shortcuts doing nothing on Windows

## [Chromium Permission Guidance] - 2026-11-18

- Show a clear Full Disk Access message when Raycast cannot read selected Chromium browser profiles

## [Support for Ardia] - 2026-11-17

- Added support for the `Ardia` browser on macOS

## [Search Profiles] - 2026-10-26

- Search 1.0.7 added profiles: each one has its own bookmarks, pins and spaces, and can be picked from the Select Profile submenu

## [Support for Search] - 2026-10-24

- Added support for the `Search` browser on macOS: its bookmarks, its pinned tabs, and its tab groups

## [Search Matching] - 2026-10-15

- Stopped the root folder name of Chromium browsers (such as "Bookmarks Bar") from fuzzy-matching searches such as "board"
- Added a Search Strictness preference so short queries such as "erp" can skip loose matches

## [Support for DuckDuckGo Browser] - 2026-10-01

- Added support for the `DuckDuckGo` browser on macOS

## [Copy Link Shortcut Preference] - 2026-09-25

- Added a preference to choose the Copy Link shortcut: ⌘ C (Ctrl+C on Windows) or ⌘ ⌥ C (Ctrl+Alt+C on Windows)

## [Bug Fix] - 2026-09-22

- Fixed the new-tab keyboard shortcut and clarified the browser action icons

## [Browser Opening and Favicons] - 2026-09-21

- Added macOS actions to open bookmarks in a new browser tab or window, plus an option to replace the current tab
- Improved Chromium favicons using local browser data and private-network fallbacks

## [Added contributor] - 2026-09-07

## [Updates] - 2026-09-06

- Memoise the Chromium bookmark and folder lists so typing in the search bar no longer rewalks the bookmark tree for every browser
- Find Brave Nightly, Vivaldi, Helium and Dia on Windows instead of only looking in the macOS application support folder
- Look for Firefox and Zen profiles in the Windows roaming app data folder instead of only the macOS application support folder

## [Chrome Account Bookmarks] - 2026-05-20

- Added support for Chrome account-synced bookmarks stored in `AccountBookmarks`

## [Bug Fix] - 2026-05-19

- Increased the Safari bookmark plist parser limit so large bookmark libraries no longer fail with `maxObjectCount exceeded`

## [Windows Support for Chromium Browsers] - 2026-04-30

- Added Windows support for Chrome, Edge, and Brave bookmarks
- Automatically refresh Chromium bookmarks when the selected profile changes on disk

## [Support for Perplexity Comet Browser] - 2026-03-04

- Added support for `Perplexity Comet` browser

## [Improvements] - 2026-03-03

- Improved browser handling and opening bookmarks
- Added profile support for Vivaldi Snapshot
- Fixed inconsistent icon usage for Brave and Edge variants
- Updated dependencies to latest versions
- Fixed formatting and code style issues

## [Bug Fix] - 2026-02-18

- Updated bundled `sql-wasm.wasm` to match upgraded `sql.js` v1.13.0, fixing `TypeError: a is not a function` crash in Firefox, LibreWolf, and Zen bookmark hooks

## [Support for Vivaldi Snapshot Browser] - 2026-02-17

- Added support for `Vivaldi Snapshot` browser.

## [Bug Fixes] - 2026-02-12

- Fixed permission errors (EPERM) when accessing Chrome and Arc browser Local State files ([#16481](https://github.com/raycast/extensions/issues/16481))
- Improved error handling for file access operations to gracefully handle permission restrictions
- Fixed dependency conflicts by downgrading ESLint to version 9 for compatibility with existing plugins
- Fixed linting issues by removing unused catch variables and invalid ESLint rule references

## [Support for Helium Browser] - 2025-12-08

- Added support for `Helium` browser.

## [Support for libreWolf] - 2025-12-07

- Added support for `LibreWolf` browser.

## [Bug Fixes] - 2025-11-10

- Improved error handling for directory reading.

## [Support for ChatGPT Atlas Browser] - 2025-10-23

- Added support for `ChatGPT Atlas` browser.

## [Fix Zen Support] - 2025-08-19

- Fix Bundle ID for Zen Browser.

## [Add Quicklinks Support] - 2025-07-07

- Added action to create `Quicklink` from bookmark.

## [Support for Dia and Ghost Browser] - 2025-06-26

- Added support for `Dia` browser.
- Added support for `Ghost Browser`.

## [Support Island Browser] - 2025-01-30

- Added support for `Island` browser.

## [Support Whale Browser] - 2024-12-14

- Added support for `Whale` Browser Desktop.

## [Update Logo] - 2024-12-11

- Updated to latest logo since rebrand.

## [Support Zen Browser] - 2024-11-26

- Added support for Zen Browser Desktop.

## [Support for Prisma Access] - 2024-11-24

- Add support for `Prisma Access` browser.

## [Support for Chrome Beta] - 2024-01-12

- Add support for `Chrome Beta` browser.

## [Bug Fixes] - 2024-02-01

- Fixed sort by score issue

## [Bug Fixes] - 2023-12-29

- Fixed an issue where the selected item would not be the first one after the search text changed

## [Support for Sidekick] - 2023-12-18

- Add support for `Sidekick` browser

## [Support for Brave Nightly] - 2023-12-09

- Add support for `Brave Nightly` browser.

## [Support for Firefox Dev edition] - 2023-11-24

- Add support for `Firefox Dev` browser, which uses the same profiles as `Firefox`.

## [Bug fixes] - 2023-11-21

- Improved search results
- Fixed `toLocaleCompare` issue

## [Bug Fixes] - 2023-11-03

- Fixed an issue where Chrome bookmarks with no title were not displayed.

## [Bug Fixes] - 2023-10-25

- Fixed an issue where Arc bookmarks could break the extension.

## [Open browser bookmark preference] - 2023-10-25

- Added a preference to open the browser from which the bookmark originated, instead of your default browser.

## [Improvements] - 2023-10-18

- Always sort the bookmarks by their frecency

## [Support for Arc] - 2023-09-22

- Add support for `Arc` browser

## [Extension Icon] - 2023-09-18

- Update extension icon to match Raycast icons style and avoid any mismatch with "Day One" app

## [Support for Vivaldi and Edge Dev Browsers] - 2023-07-30

- Add support for `Vivaldi`, `Edge Dev` and `Edge Canary` browsers

## [Improvements] - 2023-07-19

- Show the domain of the bookmark as a subtitle. Note that you can disable this setting in the preferences.
- Updated the fuzzy search parameters to enhance accuracy and relevance in search results.

## [Support for Brave Beta and Chrome Dev Browser] - 2023-07-09

- Add support for `Brave Beta` and `Chrome Dev` browsers

## [Fuzzy Search] - 2023-06-27

- Add fuzzy search functionality to enhance search results and user experience

## [Invalid URL Error Fix] - 2023-05-30

- Validate URLs before creating URL objects to prevent `TypeError: Invalid URL` errors

## [Various Fixes] - 2023-05-16

- Support root bookmark folders for Safari
- Use the only browser by default if the user has exactly one browser
- Fix `JS heap out of memory error` if the user has hundreds, if not thousands of bookmarks

## [Support for Edge] - 2023-05-05

Added support for `Microsoft Edge` Browser

## [Open Source] - 2023-04-29

Open Source the Search Browser Bookmarks extension

## [Added Extension to Store] - 2021-11-30

Search Browser Bookmarks added to the Raycast Store
