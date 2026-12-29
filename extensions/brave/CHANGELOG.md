# Brave Changelog

## [Brave Origin Beta support] - {PR_MERGE_DATE}

- Select Brave Origin Beta in preferences to open its windows and search its own profiles, bookmarks and history.

## [Fix switching tabs across windows] - 2026-11-18

- **Search Tabs**: Switch to Tab now brings the tab's window to the front when several Brave windows are open, and finds the tab by its id so it still works after the window order changes

## [Improvements] - 2026-11-08

- **Search Bookmarks**: Create Quicklinks from saved bookmarks
- **Search Bookmarks**: Clarify the selected bookmark's Open in New Tab action with a dedicated icon
- **Search Tabs**: Open blank tabs, reopen the selected URL in another tab, copy titles, create Quicklinks, and reload the tab list
- **Search Tabs**: Match tabs playing audio, muted tabs, and picture-in-picture videos, including labels combined with memory or inactive-tab metadata
- **Search Tabs**: Restore the macOS-only Move to New Window and Move to Private Window actions

## [Windows support] - 2026-10-31

### ✨ New

- Added Windows support.
- Added `Open New Window` command.
- Added `Open New Incognito Window` command.
- Added custom executable and User Data directory preferences for Windows.

### 💎 Improvements

- Support Brave, Beta, and Nightly on Windows.
- Added copyable error reports and count-aware bookmark labels with `raycast-kit`.
- Tab-switching now uses a Rust helper for more reliable and faster behaviour.
- Improved and added new keyboard shortcuts.

### 🐞 Fixes

- Fixed `Search Tabs` items sometimes opening a new tab.

## [Fix Missing History Database] - 2026-08-16

- Fixed New Brave Tab crashing when the selected Brave profile has not created a History database yet.
- Fixed profile discovery for Brave Beta and Brave Nightly.

## [Fix History Search] - 2026-07-19

- Fixed history search failing with a "database is locked" error while Brave is running.

## [Bookmark Folder Search] - 2026-01-05

- Added support for searching bookmark folders.
- Added an action to open all bookmarks in a folder simultaneously.

## [Bookmarklets Support] - 2025-12-19

- Added support for executing bookmarklets

## [Improvements & Dependency Updates] - 2025-12-09

- Enhanced URL keyword extraction for better search filtering of tabs and history
- Refactored tab opening logic to use shell commands for improved reliability
- Added URL validation for favicons, falling back to globe icon for non-HTTP protocols
- Improved history search to match against both title and URL
- Enabled client-side filtering on tab search list
- Upgraded `@raycast/api` and `@raycast/utils` to latest versions
- Updated TypeScript, ESLint, and Prettier to latest versions
- Migrated to `@raycast/eslint-config` with flat config

## [Brave Nightly and Brave Beta support] - 2023-12-07

- Added support for Brave Nightly and Brave Beta for all commands
- New `Brave Browser Option` Dropwdown to select which Brave Browser to use in the preferences

## [Bug Fixes & New Actions] - 2023-03-28

- Fix errors caused by inconsistent number of hooks
- Fix "Search Brave History" not properly switching between profiles
- Fix "Open Empty Tab" action not working
- Improve speed of searching bookmarks, fixing appearance of search not working if there are many bookmarks
- Add "Move To New Window" action for tabs
- Add "Open In New Window" action for history and bookmark items
- Add support for opening tabs/items in incognito mode

## [Profiles Support] - 2023-01-25

- Added support for profiles across all commands
- Added support for opening tabs in different profiles

## [Search Bookmarks action] - 2022-12-17

- Added search bookmarks action
- Refactored code to use new useSQL hook

## Added Brave - (2022-03-18)

Initial version code
