# Downloads Manager Changelog

## [Move and Mark Downloads] - {PR_MERGE_DATE}

- Move the latest download to a chosen folder. Mark multiple items to move or trash together, or cut items and paste them in another folder.

## [Add Latest Downloads widget] - 2026-12-17

- Added the `Latest Downloads` widget for Root Search. It lists up to nine of the newest items in your downloads folder, sorted by the `Latest Download Order` preference, with a relative time for the date that order uses. Click an item to open it, or set the widget's `Primary Action` preference to copy it instead. Each item also has `Show in Finder` (File Explorer on Windows). Click the card to open `Manage Downloads`.
- The widget has its own `Primary Action` and `Show Hidden Files` preferences, like `Manage Downloads`.

## [Paste Downloads Sequentially] - 2026-12-11

- Added the `Paste Downloads Sequentially` command. Run it once to paste the latest downloaded file, again to paste the one before it, and so on. Folders are skipped. The sequence restarts from the latest download after a period of inactivity, set in the command's preferences.

## [Fix render timeout for large Downloads folders] - 2026-11-06

- Fixed a render timeout when loading large Downloads folders by making all file I/O (directory scans, stat calls) asynchronous so Raycast's UI thread is not blocked.

## [Fix preview freezes] - 2026-11-05

- Removed inline image previews that could freeze Manage Downloads or cause render timeouts on macOS. Use Quick Look with `⌘Y` or the Action Panel to preview images and other files.
- Kept text previews and file metadata in the detail pane, and stopped loading previews while the detail pane is hidden.

## [Fix Quick Look preview process leak] - 2026-11-01

- Fixed Manage Downloads slowing down and becoming unresponsive on large Downloads folders. Quick Look previews that timed out leaked a background process and a temp directory for every previewed item; timed-out previews are now killed, and starting a new preview cancels the previous one.
- Quick Look no longer runs for `.zip` and `.ipynb` files. `qlmanage` does not return for either type, so there was never a thumbnail to show.

## [Add Rename action] - 2026-10-24

- Added a Rename action to Manage Downloads (`⌘⇧R` on macOS, `Ctrl+Shift+R` on Windows) that renames the focused download and keeps your place in the list.

## [Align shortcuts with Search Screenshots] - 2026-09-09

Bring Downloads Manager closer to Raycast's native Screenshots extension's "Search Screenshots" command, making common file actions and keyboard shortcuts more consistent across Raycast.

- Added a Primary Action preference to copy downloads with Enter, while keeping Open as the default.
- Added pasting the selected download to the focused app with Command+Enter on macOS or Ctrl+Enter on Windows.
- Added Open and Reveal shortcuts and switched Copy Path to Raycast's standard platform-specific shortcut.
- Organized the action menu consistently across list and grid layouts.

## [Add toggle to show filename being deleted permanently] - 2026-08-30

- Added a toggle to the preference to show/hide the latest downloaded file being permanently deleted.

## [Fix download management reliability] - 2026-08-25

- Fixed moving downloads to Trash on macOS when the Downloads folder is backed by iCloud Drive, including keeping the list accurate when only some selected items move successfully ([#29951](https://github.com/raycast/extensions/issues/29951), [#30503](https://github.com/raycast/extensions/issues/30503)).
- Reduced memory usage while loading large Downloads folders and generating text previews to prevent worker out-of-memory crashes ([#24383](https://github.com/raycast/extensions/issues/24383)).

## [Add Copy Path action] - 2026-05-18

- Added a "Copy Path" action to the Manage Downloads command that copies the focused download's absolute path as text (shortcut: `⌘⇧.` on macOS, `Ctrl+Shift+.` on Windows).

## [Upgrade Delete Latest Download Command] - 2026-04-27

- Address [#26296](https://github.com/raycast/extensions/issues/26296) by upgrading Delete Latest Download Command to support background deeplinks without focusing Raycast.
- Added Toggle Deletion Behavior command to switch between moving downloads to Trash and permanently deleting them.
- Added faster repeated deletion from Manage Downloads after confirming a move-to-Trash action once.
- Documented that background permanent deletion requires foreground approval while foreground permanent deletion still prompts every time, and that canceling foreground permanent deletion disables background permanent deletion until the next approval.

## [Add file preview] - 2026-02-25

- Added file preview in Manage Downloads: image previews (macOS only) and metadata for downloaded files.
- Added utility functions for Quick Look previews on macOS (using ql-manage).
- Added pagination for Manage Downloads to combat OOM crashes
- Added preference for toggling the preview image
- Made action preferences persist using cached states
- Added shortcut for toggling metadata view
- Added sub-directory navigation

## [AI tools] - 2025-12-25

- Added the `Get Latest Download` tool to get the path of the latest download with Raycast AI.
- Added the `Copy Latest Download` tool to copy the latest download with Raycast AI.
- Added the `Delete Latest Download` tool to delete latest download with Raycast AI.
- Added the `Open Latest Download` tool to open the latest download with Raycast AI.
- Added the `Paste Latest Download` tool to paste the latest download into the currently opened window with Raycast AI.
- Added the `Show Latest Download` tool highlight the latest download in the downloads folder with Raycast AI.

## [Add Windows support] - 2025-12-19

- Added support for Windows

## [Fixes] - 2025-12-10

- Fixes [#23514](https://github.com/raycast/extensions/issues/23514)
- Updated dependencies

## [Add Grid layout] - 2025-12-01

- Added a Grid layout to the Manage Downloads command. Comes with an Action to toggle between layouts as well as a Preference for setting the default layout

## [Add delete last downloaded item command] - 2025-06-03

- Added the command `Delete Latest Download`, which deletes the latest download.

## [Add new commands] - 2025-05-22

- Added the command `Paste Latest Download`, which pastes the latest download to the foremost active app.

## [Add reload action] - 2025-05-07

- Added a reload action to fetch the latest downloads in the `Manage Downloads` command.

## [Enhancement] - 2025-02-25

- Updated the `Show Latest Download` command to display the most recent download file.

## [Add file order preference] - 2025-01-07

- Added a preference to sort files by added, modified, or created time in the `Manage Downloads` command.

## [Add show hidden files preference] - 2024-12-22

- Added a preference to show hidden files in the `Manage Downloads` command

## [Add close window script] - 2024-10-29

- Added a script to close the window to ensure it closes after the action is completed

## [Check Permission] - 2023-06-21

- Added a check for access to the configured Downloads folder

## [Add new action] - 2023-03-30

- Added the action `Copy File` for the `Manage Downloads` command

## [New preference] - 2023-01-23

- Added quick look to `Manage Downloads` command
- Added preference to customize downloads folder

## [Add new commands] - 2022-10-08

- Added the command `Copy Latest Download`, which copies the latest download to the clipboard.
- Added the command `Show Latest Download`, which reveals the latest download in Finder.

## [Initial Version] - 2022-08-22
