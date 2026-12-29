# Terminal Finder Changelog

## [Fix cmux → Finder] - {PR_MERGE_DATE}

- Fixed `cmux → Finder` failing with a JSON error when cmux prints its sidebar state as plain text (ref: [Issue #36169](https://github.com/raycast/extensions/issues/36169))

## [Open in New Window Preference] - 2026-12-20

- Added an optional **Open in New Window** preference to open Finder and Clipboard directories in a new terminal window instead of a tab in an existing window

## [Add Rex Support] - 2026-12-07

- Added support for [Rex](https://www.superlogical.com/rex) by Superlogical

## [Add Tern Support] - 2026-10-14

- Added support for [Tern](https://stencil.so/tern)
- `Tern → Finder` reads the focused block's working directory with Tern's bundled CLI instead of typing into the terminal
- Fixed `cmux → Finder` opening Finder's AirDrop window instead of the directory
- Commands that open a directory in a terminal pass the app's path, so Raycast can't pick another app with a similar name

## [Fix Crash With No Terminal Window] - 2026-09-11

- Show a friendly error instead of crashing when Terminal is running with no open windows (ref: [Issue #30965](https://github.com/raycast/extensions/issues/30965))

## [Bugfix] - 2026-05-27

- Show a helpful recovery message when cmux reports a broken automation socket.

## [Update] - 2026-03-27

- Added support for `cmux`
- Switched `cmux` integration to the bundled CLI for reliable workspace creation and working-directory lookup

## [Better "Finder" Errors] - 2026-01-12

- Show a better error message when no **Finder** window open or when trying to pass non-filesystem folder (e.g. **Recents**) (ref: [Issue #24386](https://github.com/raycast/extensions/issues/24386))

## [Fix Kitty Casing] - 2026-01-12

- Fix "Kitty" terminal not working due to different casing (ref: [Issue #24377](https://github.com/raycast/extensions/issues/24377))

## [Enhancements] - 2026-01-05

- A new quick command to jump from X to Y
- Added README.md
- Added support for Kitty
- Updated `command` `description`s to be more precise
- Added error handling in existing `runAppleScript`

## [Update] - 2024-12-29

- Added support for Ghostty

## [Update] - 2024-02-05

- Added support for WezTerm

## [Update] - 2023-03-02

- Updated `@raycast/api`
- Removed `run-applescript`
- Unset `LC_ALL` environment variable before running AppleScripts in order to avoid localization errors when starting the terminal application.

## [Update] - 2022-11-18

- Updated `@raycast/api`
- Added clipboard to terminal commands
