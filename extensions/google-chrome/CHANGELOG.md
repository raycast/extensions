# Google Chrome Changelog

## [Show search errors] - {PR_MERGE_DATE}

- Search Bookmarks, Search Tabs, and Search Windows now show the original error message when a search fails unexpectedly.

## [Ask for Full Disk Access] - 2026-12-30

- When macOS blocks Raycast from reading Chrome's files, Search History and Search Bookmarks now ask for Full Disk Access with a button to open System Settings, instead of showing "No Results", an unknown error or that Chrome isn't installed.
- New Tab and Search All keep working without it, and show the request in place of your history and bookmarks.
- Fixed Search All crashing when the selected profile has no history and another one is picked.

## [Update extension icon] - 2026-12-28

- Update Chrome icon

## [Fix New Tab Search] - 2026-12-28

- Searching from New Tab keeps special characters such as `&`, `#`, `+` and quotes instead of cutting the search short or failing.
- Searching from New Tab works when Open Tab In Profile is set to Current Profile or Original Profile, instead of opening a blank tab.
- Opening an address that contains a quote or backslash no longer fails.

## [Copy Tab Links and Collapse Tabs] - 2026-12-23

- Added four commands to copy the active tab or all tabs in the front Chrome window as plain URLs, Markdown links, or rich text links.
- Added Collapse Tabs to toggle Chrome's vertical tab sidebar with a custom Raycast hotkey.

## [Faster Search Tabs] - 2026-12-16

- Fetch open tabs from Chrome in bulk instead of one request per tab, so Search Tabs opens much faster with many tabs open.
- Filter tabs in memory while typing instead of re-querying Chrome on every keystroke.

## [Fix Search History AI Tool] - 2026-11-05

- Return visit times from the Search History AI tool as ISO 8601 dates instead of raw Chrome timestamps.
- Fix the tool returning no results when the query contains an apostrophe.

## [Added new screenshots] - 2026-10-13

## [Sort Bookmarks by Frecency] - 2026-09-14

- Rank bookmarks opened from Raycast above rarely used ones in Search Bookmarks and Search All.
- Add a Reset Ranking action to restore a bookmark to its original position.

## [Add Search Windows Command] - 2026-08-16

- Add a new Search Windows command to search and select open Google Chrome windows.

## [Bugfix] - 2026-05-28

- Reset stale cached profile selections so history search does not show Chrome as missing.

## [Chrome Account Bookmarks] - 2026-05-20

- Added support for account-synced bookmarks stored in `AccountBookmarks`

## [Add History Open Action Shortcuts] - 2026-05-13

- Add keyboard shortcuts for opening history items in the current or original profile.

## [Fix Chrome History Search When Chrome Is Running] - 2026-05-07

- Fix searching Chrome history while Chrome keeps the history database locked.

## [Add Name Window Command] - 2026-03-04

- Add Name Window command to name the currently active Google Chrome window.

## [Fixes] - 2026-01-05

- Fix infinite rendering with depth bug in new tab `Action`
- Handle error in "new tab" `Command`

## [Support for Guest Profile] - 2025-11-17

- Add support for Guest profile in all commands
- Update dependencies to latest versions

## [Add Exclude Search Feature] - 2025-11-05

- Add support for excluding search terms using " -" (space + dash) prefix
- Example: "raycast -firefox" finds items containing "raycast" but not "firefox"
- Support for searching literal "-" character using "\-" escape sequence (e.g., "foo \-bar" to find "foo-bar")
- Works across all search functions: tabs, history, bookmarks, and search all
- Fix SQL injection vulnerability in history search
- Improve performance by skipping filtering when no search query is provided
- Handle invalid URLs (e.g., javascript: protocol) gracefully to prevent crashes
- Fix `ERR_INVALID_URL` error in Tab class methods (realFavicon, googleFavicon, urlWithoutScheme)
- Display warning icon and helpful message for bookmarks/history with unsupported URL protocols

## [Improvements] - 2025-10-13

- Fix weird issue with a constant not working (ref: [#22053](https://github.com/raycast/extensions/issues/22053), [#22026](https://github.com/raycast/extensions/issues/22026), [#21966](https://github.com/raycast/extensions/issues/21966), [#21973](https://github.com/raycast/extensions/issues/21973), [#21928](https://github.com/raycast/extensions/issues/21928))
- Add support for searching history in a specific profile.
- Add support for getting all Chrome profiles in AI
- Rewritten some of the logic to use `usePromise` instead of `useEffect`
- Updated dependencies, mainly SQL.js was giving issues

## [Fix Search Bookmarks] - 2025-10-01

- Fix the "Search Bookmarks" command returning an error when the hard-coded default profile directory does not exist.

## [Update the dependencies to fix search history and find tab] - 2025-09-03

## [Chore: Updated contributors] - 2025-09-03

## [Add Refresh Tab Command] - 2025-08-25

- Add Reload Tab action to refresh a selected tab in the Search Tab command.

## [Fix New Tab Command React Hooks Violation] - 2025-05-27

- Fix React Rules of Hooks violation causing TypeError when opening new tabs.
- Improve error handling for profile and history data loading.

## [Add Omnibox-like search behavior for New Tab] - 2025-05-07

- Add support for entering URLs or search terms in a single input field, mimicking Chrome's Omnibox behavior.

## [Add Copy Title action for Search Tab] - 2025-04-22

- Add the ability to create new incognito window.

## [Add Copy Title action for Search Tab] - 2025-02-11

- Add Copy Title action for Search Tab command.

## [Add AI Tools] - 2025-02-21

## [Allow to configure profile path] - 2025-01-18

- The path for your profile can be configured in the settings. This allows you to use a different profile than the default one.

## [Fix] - 2025-01-09

- Fix Search Tabs command when "Extract the favicon from every open tab" is enabled.
- Fix bookmark list in the Search All command.

## [Add Search All Command] - 2024-08-01

- Add Google Chrome tabs and history, bookmarks search.

## [Fix Search History window] - 2023-12-19

- Fix Search History window not opening when the app is open but no window is opened.

## [Multi-word tab search enhancements and vulnerability fixes] - 2023-12-08

- Order-insensitivity: search "foo bar" now works with title/url "bar foo" or "foo bar".
- Spacing-insensitivity: search "foo bar" and "foo bar" now work with title/url "foo bar".
- URL-title-insensitivity: search "foo bar" now works for title "bar" on url "foo.com"
- Updated dependent packages to resolve vulnerabilities listed in npm audit

## [New shortcut] - 2023-09-18

- Add shortcut for make quick quicklinks when searching tabs.

## [New shortcut] - 2023-08-21

- Changed shortcut for Close Tab in the Search Tab command.

## [Added better debug] - 2023-04-25

- Increase exception message to diagnose issues

## [Search url] - 2023-04-01

- Added support to match url in bookmark and history search

## [New Window] - 2023-03-22

- Add the ability to create new window

## [Tab closing] - 2023-03-10

- Add the ability to close tabs

## [Performances improve] - 2023-01-26

- Improved getting open tabs speed

## [Profiles support] - 2023-01-24

- Added support for profiles across all commands
- Added support for opening tabs in different profiles

## [Search Bookmarks action] - 2022-12-17

- Added search bookmarks action
- Refactored code to use new useSQL hook

## [Open Tab feature] - 2021-11-08

- Add Open Tab action to action panel

## [History] - 2021-10-26

- Add Google Chrome history search

## [Initial Version] - 2021-10-20

- Add Google Chrome extension
