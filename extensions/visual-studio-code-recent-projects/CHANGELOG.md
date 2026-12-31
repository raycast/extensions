# Visual Studio Code Changelog

## [Fix crash on Linux] - {PR_MERGE_DATE}

- Open local and remote projects through the editor CLI when not running on Windows or macOS, instead of failing silently.
- Show an error when a local project does not open, and when the selected build is not `Code` on Linux.
- Read recent projects from `$XDG_CONFIG_HOME` or `~/.config` when not running on Windows or macOS.
- Fall back to the `code` CLI and `/usr/share/code` when not running on Windows or macOS, instead of throwing `The "path" argument must be of type string`.
- Label the "Close Other" action as "Reuse Window" on Linux, because the editor CLI does not close other windows.
- Write `storage.json` atomically when removing recent projects, and show an error if the write fails.

## [Show cached Git branches immediately] - 2026-12-21

- Skip the startup delay for recent projects with a cached branch. Keep new Git lookups staggered.

## [Add Ask AI Support] - 2026-12-08

- Find recent and pinned projects, open recent projects, and check Git branches for local projects.
- List installed extensions and their versions, search the marketplace, and open extension pages in the browser.
- Install and uninstall extensions after confirming the exact extension ID.
- Search Command Palette entries with the Raycast for VS Code companion extension.

## [Recent Projects Widget] - 2026-12-28

- Added a **Recent Projects** widget that lists your pinned projects, followed by your recent projects, for the build selected in the extension preferences.
- Clicking a project opens it in the selected build. Local projects can also be revealed in Finder or Explorer, and their path can be copied.

## [Add Grok Build] - 2026-12-07

- Add `Grok Build` as a build option (macOS). It shares Cursor's bundle ID and data folder, so both are handled.

## [Fix: Git error toasts for unavailable projects] - 2026-11-06

- Stop showing a "Git Error" toast when the Git branch of a recent project can't be resolved, e.g. when the folder was deleted, is on an unreachable SSH mount, or is a worktree whose main repository was removed. The branch is now hidden instead.

## [Fix Open Agents Window on macOS] - 2026-10-15

- Fix `Open Agents Window` failing on macOS with `spawnSync ENOENT` by not quoting the CLI executable path when spawning without a shell. Fixes [#32324](https://github.com/raycast/extensions/issues/32324).

## [Added new screenshots] - 2026-10-13

## [Open Agents Window command and enhancements] - 2026-09-28

- Add `Open Agents Window` command: opens Agents Window for VSCode, opens Antigravity 2.0 for Antigravity IDE
- Add support for `Antigravity IDE` (replaces Antigravity)
- Add `Open in new tab` preference: opens the folder in a new terminal tab
- Use `wt.exe` (for Windows Terminal) so the default profile is used instead of CMD every time
- Optimize Git branch fetching with caching
- Bump all dependencies to the latest

## [Fix: Crash with remote SSH entries] - 2026-09-16

- Fixed "Maximum update depth exceeded" crash when the recent projects list contains remote SSH entries. Items now use their full URI as a stable identifier, preventing Raycast from re-creating items during navigation. Fixes [#31120](https://github.com/raycast/extensions/issues/31120).

## [Fix: Terminal shortcut conflict] - 2026-09-03

- Changed the terminal action shortcut to `Cmd` + `Shift` + `T` on macOS and `Ctrl` + `Shift` + `T` on Windows to avoid conflicting with `Open With…`. Fixes [#28408](https://github.com/raycast/extensions/issues/28408).

## [Fix: Opening workspaces on Windows] - 2026-08-19

- Fixed `.code-workspace` entries on Windows opening as a new empty file instead of the workspace. The `file://` URI was passed to the editor as a positional argument, which the VS Code CLI interprets as a file path. Windows now opens all local entries by path, completing the revert in [#28913](https://github.com/raycast/extensions/pull/28913).

## [Fixes] - 2026-08-03

- Fix `saveEntries` failing on Windows with `spawn sqlite3 ENOENT` by writing to the VS Code state database through `node:sqlite`, with a fallback to the `sqlite3` CLI
- Fix VSCodium - Insiders extensions folder and URL handler resolution
- Fix `Open With VSCode` on network shares (UNC paths) and local drives
- Fix the `Commands` command hanging on mid-write reads; now polls with a timeout and retries
- Add `Copy Error` primary action to failure toasts.
- Add icons to the recent projects entry type dropdown.
- Bump all dependencies to the latest

## [Revert: Windows project opening] - 2026-06-21

- `getSelectedFinderItems` works on Windows; reverted.
- Using the URL handler causes previous VS Code windows to close; reverted.
- Bumped dependency versions

## [Update] - 2026-06-17

- Added support for Devin Desktop.

## [Fix: Windows project opening] - 2026-06-17

- Fixed Windows project opening so recent projects are launched through the selected editor URL handler instead of Explorer.

## [Fix: macOS user Applications path] - 2026-06-05

- Fixed `product.json` resolution when Visual Studio Code is installed in `~/Applications`.

## [Update] - 2026-06-02

- Added support for IBM Bob.

## [Fix: Search Recent Projects empty on macOS] - 2026-06-02

- Fixed `Search Recent Projects` showing no results on macOS with VS Code 1.118+. The shared storage database (`.vscode-shared/sharedStorage/state.vscdb`) is placed in the home directory on all platforms, not inside `~/Library/Application Support`. Also removed a spurious `User/` path segment from the Windows shared storage path. Fixes [#28311](https://github.com/raycast/extensions/issues/28311).

## [Fix: Recent Projects on Windows] - 2026-05-25

- Fixed `Search Recent Projects` on Windows by reading the current VS Code state key `recently.opened` while keeping compatibility with the older `history.recentlyOpenedPathsList` key used by older VS Code internals.
- Added support for VS Code shared storage and extended the `storage.json` fallback added in the 2026-05-04 fix by merging `backupWorkspaces` and `profileAssociations`, so local and remote recent entries still appear when the primary list is incomplete.
- Improved `Remove` and `Remove All` so DB-backed entries are cleared while storage-backed duplicates are hidden for the current Raycast session.
- Fixed Windows remote workspace opening to pass encoded `vscode-remote://` URIs through the VS Code CLI unchanged.
- Added shared shortcut definitions based on Raycast common shortcuts where possible, with explicit Windows mappings for custom bindings.
- Improved VS Code CLI path detection for both user and system installs on Windows.

## [Fix: Recent projects on Windows] - 2026-05-17

- Fixed shared storage lookup for recent projects on Windows.

## [Fix: Windows app path resolution] - 2026-05-11

- Fixed `product.json` resolution for Windows builds that use VS Code's versioned resources layout.

## [Fix: Shared Storage Support] - 2026-05-07

- Added Shared Storage support for new version of VS Code

## [Fix] - 2026-05-25

- Fixed `Search Recent Projects` returning no results for VS Code Insiders users. Recent Insiders builds no longer write `history.recentlyOpenedPathsList` to `state.vscdb`; the extension now falls back to reading recent folders from `storage.json` (`lastKnownMenubarData`) when the DB key is absent. Stable VS Code builds are unaffected. (Fixes [#27440](https://github.com/raycast/extensions/issues/27440), originally shipped 2026-05-04)

## [Update] - 2026-04-07

- Added support for Qoder.

## [Update] - 2026-03-30

- Added support for Lingma.

## [Fix: Windows Support] - 2026-01-08

- Resolved `setLocale` warnings in bash by clearing environment variables.
- "Commands" command now supports Windows.
- "Open With VSCode" command now works on Windows.
- "Open New VSCode" command now supports Windows.
- Updated Dependencies

## [Update] - 2025-12-12

- Added Windows support

## [Update] - 2025-11-25

- Added support for Antigravity.

## [Enhancements] - 2025-11-19

- Improved `Search Recent Projects` for remote workspaces by fuzzy matching remote authorities.

## [Update] - 2025-08-04

- Added support for Kiro.

## [Update] - 2025-03-05

- Added support for Trae CN.

## [Update] - 2025-03-03

- Fixed support for VSCodium - Insiders.
- Sorted the list of builds in alphabetical order within the extension settings.

## [Update] - 2025-03-02

- Adds support for Positron as an option in the extension settings.

## [Performance] - 2025-03-02

- Fixed performance issue in ⁠Search Recent Projects command by implementing caching for application data retrieval. This significantly improves responsiveness when displaying many recent projects and eliminates rendering loop warnings.

## [Improvements] - 2025-02-27

- Improved UI by showing the actual editor name and icon (Windsurf, VSCodium, Cursor, etc.) in both `Search Recent Projects` and `Show Installed Extensions` commands.
- Improved the `Uninstall Extension` action by adopting a destructive style, adding a shortcut, and enhancing the user experience by displaying the extension name in the confirmation dialog.
- Added support for VSCodium - Insiders.

## [Update] - 2025-02-22

- Adds support for Trae as an option in the extension settings.

## [Fix] - 2025-01-02

- Fix the issue where users cannot open a new window when using a language pack.

## [Update] - 2024-12-04

- Adds support to customize the color for git branch tag (default is green). Inspired by [#15693](https://github.com/raycast/extensions/issues/15693).

## [Fix] - 2024-12-05

- Improved error handling for ambiguous git HEAD argument.

## [Update] - 2024-12-02

- Adds support to see Git branch in `Search Recent Projects`. Inspired by [#15626](https://github.com/raycast/extensions/issues/15626).

## [Update] - 2024-11-17

- Adds support for Windsurf as an option in the extension settings.

## [Chore] - 2024-09-02

- Added missing contributor

## [Update] - 2024-05-31

- Add keywords for VSCodium and Cursor

## [Fix] - 2023-12-27

- Fix crash when there is no `metadata` in an extension manifest

## [Update] - 2023-12-09

- Add `Open New Window` command

## [Update] - 2023-12-06

- Add actions to remove one or all entries from the recent projects list

## [Enhancements] - 2023-12-07

- Added Open and close other windows action

## [Fix] - 2023-11-28

- Hopefully Fix the "Open With Terminal" action by using the bundle identifier and checking that it exists

## [Update] - 2023-11-28

- Add `Open With Terminal` action (only for directories)
- Add command preferences for Terminal app

## [Fix] - 2023-09-22

- Properly support VSCodium and Cursor in for commands relating to extensions

## [Update] - 2023-08-25

- Adds support for Cursor as an option in the extension settings.

## [Fix] - 2023-08-09

- Fixed a bug that caused the extension to crash if wrong build was selected

## [Fixes] - 2023-08-02

- Fix some issues with invalid URLs that cause crashes.

## [Update] - 2023-07-12

- Make it possible to open remote workspaces.

## [Update] - 2023-06-29

- Make it possible to open the currently opened Finder folder on vscode

## [Update] - 2023-06-07

- Add `Show Installed Extensions` command
- Add `Install Extension` command
- Add `Commands` command

## [Update] - 2023-01-31

- Updated pinned projects logic
- Cleaned up file structure
- Restructure components

## [Update] - 2023-01-03

- Adds support for VSCodium as an option in the extension settings.

## [Updates] - 2022-10-13

- Added preference to keep section order. Disabled by default to keep current behavior.

## [Fixes] - 2022-07-03

- Fixed an issue where some characters will display as percentage encoded format.

## [Fixes] - 2022-05-25

- Reverted back to using the VS Code SQLite DB to load recent projects.
- Fixed an issue where only 10 recent projects would load.

## [Updates] - 2022-05-25

- Fixed a bug where it was unable to open project that has space in path
- Fixed so deleted paths are not visible in the list

## [Updates] - 2022-05-23

Adds back the support for remote workspaces that got broken in an earlier fix

## [Updates] - 2022-05-12

Fixed the filter rules

## [Updates] - 2022-05-12

Fixed missing workspaces from previous update.

## [Updates] - 2022-05-09

Adds sqllite db support for recent files/folders which is used from Visual Studio Code v1.65.0.

## [Updates] - 2021-10-13

Fixed show in finder action, and added development actions.

## [Initial Version] - 2021-10-12

Add Search Recent Projects in VS Code extension
