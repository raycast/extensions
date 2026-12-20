# Grok Build Changelog

## [Update logo] - {PR_MERGE_DATE}

- Update Grok Build logo

## [Fix Opening Folders on Windows] - 2026-12-15

- Fix `Open in Grok Build` opening a project folder in File Explorer instead of the editor on Windows

## [Support Grok Build App Bundle] - 2026-12-10

- Resolve the installed macOS app bundle (`Grok Build` or `Cursor`) dynamically instead of hardcoding `"Cursor"`, fixing project opening, new windows, active workspace switching, and CLI resolution on Grok Build installs

## [Fix Recent Projects Crash] - 2026-12-08

- Fix Search Recent Projects crashing with React error #185 by giving every list item a stable `id` (file path for local entries, full URI for remote entries)

## [Rebrand to Grok Build] - 2026-12-07

- Rename the extension from Cursor to Grok Build in the Raycast UI, preferences and README
- Keep "cursor" as a search keyword so existing users can still find the commands

## [Windows Support] - 2026-11-21

- Add Windows support for all commands
- `Open with Cursor` opens the items selected in File Explorer, or the current folder when nothing is selected
- `Show Active Workspaces` lists and focuses Cursor windows on Windows
- Use cross-platform keyboard shortcuts
- Stop showing a "Git Error" toast when the Git branch of a recent project can't be resolved (e.g. a deleted folder or no Git installed); the branch is hidden instead
- Fix project paths containing encoded characters (e.g. spaces) being passed to the Cursor Directory integration and cross-extension callbacks
- Update to the latest Raycast API

## [Fix Remote Project Icons] - 2026-11-09

- Add the missing remote icon so SSH and other remote projects no longer show an empty placeholder

## [Fix Active Workspaces Across Spaces] - 2026-11-04

- List Cursor windows across all macOS Spaces and switch to their Space when focusing a window
- Batch Window menu reads to keep active workspace discovery fast
- Discover the Window menu regardless of Cursor's language and pass window titles as script arguments
- Focus the selected window when multiple Cursor windows share the same title
- Keep focusing uniquely titled windows when other windows open or close before selection
- Request a refresh when the number of same-titled windows changes before focusing

## [New Feature] - 2026-06-15

- Add "Show Active Workspaces" command to list and switch between open Cursor windows

## [Add Keyboard Shortcut and Missing Icon] - 2026-05-16

- Add a dedicated Cursor icon asset for Raycast action icons
- Use the shared icon asset for project open actions
- Add the standard remove shortcut to uninstall extension actions

## [Update] - 2026-01-14

- Update description

## [Updated README] - 2025-02-26

## [Git Branch] - 2025-02-14

- Display the current Git branch for recent projects in `Search Recent Projects` command as in [VSCode](https://www.raycast.com/thomas/visual-studio-code) extension

## [Documentations] - 2024-10-15

- Correct extension title in readme and changelog
- Add extension slogan below the title
- Add a badge for the Raycast Cross-Extension Conventions
- Add documentation for the Cross-Extension usage

## [Features] - 2024-10-11

- Add integration with [Cursor Directory](https://www.raycast.com/escwxyz/cursor-directory)

## [Initial Version] - 2024-09-25

- Add similar [VSCode](https://www.raycast.com/thomas/visual-studio-code) commands for Cursor
