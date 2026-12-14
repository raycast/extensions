# Zed Recent Projects Changelog

## [Zed Nightly Build] - {PR_MERGE_DATE}

- Add Zed Nightly to the Build preference, so recent projects can be searched and opened in Zed Nightly.

## [Fix Open with Zed for Paths with Spaces] - 2026-11-18

- Fix Open with Zed doing nothing on macOS when the selected Finder item's path contains a space. The path is no longer URL-encoded before it is handed to Zed.

## [Open WSL Projects That Use the Default User] - 2026-10-13

- Fix WSL projects opened with the distribution's default user showing as "SSH: null" and failing to open. They are now recognised as WSL projects and opened with `--wsl <distro>` ([#25742](https://github.com/raycast/extensions/issues/25742))

## [Dismiss Raycast During Project Launch] - 2026-10-05

- Fix Search Recent Projects making Raycast appear unresponsive while waiting for Zed to launch. Raycast now dismisses immediately after selection, matching the Visual Studio Code extension's behavior.

## [Open in New Window Preference] - 2026-09-25

- Add an "Open in New Window" preference to the "Open with Zed" and "Search Recent Projects" commands that opens items in a new Zed window.
- Change the "Move Up" and "Move Down" shortcuts for pinned entries to `⌘⌥↑` / `⌘⌥↓` to match Raycast 2.0.
- Change the "Pin Entry" and "Unpin Entry" shortcut to `⌘.` to match Raycast 2.0.
- Add Windows shortcuts for pinning, moving and removing entries, following Raycast's standard shortcuts.

## [Fix Missing PATH Entries from ~/.zshrc] - 2026-09-10

- Fix `PATH` (and other rc-file-only env vars) not being visible to processes spawned by Zed (e.g. external formatters) when launched via this extension. The clean-env shell invocation now runs login _and_ interactive (`-ilc`) instead of just login (`-lc`), so `~/.zshrc`/`~/.bashrc`, not just profile files, get sourced.

## [Fix Project Launch in Raycast 2] - 2026-08-15

- Open projects before closing Raycast so CLI launches complete reliably.

## [Fix Nix aware `$PATH` lookup] - 2026-07-21

- Fix an issue where nix-managed language tooling (e.g. LSPs) could never be resolved from `$PATH` due to the missing `$USER` env var

## [Fix Remote Project Launch] - 2026-06-29

- Fix an issue where remote projects fail to launch from "Search Recent Projects" menu.

## [Fix Stale Project Status in Search Menu] - 2026-06-07

- Fix an issue where a project's "Open" badge and corresponding project actions failed to update when launched via the `Search Recent Projects` menu.
- Update to @raycast/api 1.104.
- Update primary action title dynamically based on window open status

## [Fix Non-POSIX Shell Support] - 2026-05-17

- Fix projects silently failing to open when the user's default shell is non-POSIX (nushell, elvish, xonsh, pwsh, ...) by falling back to `/bin/zsh` for the `env -i ... -lc` invocation. Previously only fish was handled this way.
- Surface CLI launch failures via a toast in the single-folder open action so future regressions don't fail silently.

## [Fix Environment Inheritance] - 2026-02-23

- Fix Zed inheriting Raycast environment variables when launched via extension

## [Multi-folder Workspace Support] - 2026-01-21

- Add support for multi-folder workspaces (requires Zed CLI to be installed)
- Multi-folder workspaces now display all folder names comma-separated in the title
- Fixed timestamp parsing for correct sorting of recent projects
- Improved workspace identification using database IDs for reliable tracking

## [Enhancements] - 2026-01-15

- Add colored dots per project for easy visual identification
- Show green "Open" tag for projects currently open in Zed
- Reorder list when opening a project to show it at the top
- Add "Close Project" action to close open Zed windows directly (macOS only)
- Add "open" and "closed" keywords to filter projects by typing in the search bar

## [Windows Support] - 2025-12-28

- Added Windows support.

## [Update] - 2025-11-03

Update to @raycast/api 1.103, fix types, and add tests to Zed db schema v30.

## [Fixes] - 2025-10-15

- Fix projects loading if user has custom configuration in ~/.sqliterc.

## [Fixes] - 2025-09-16

- Fix broken pinned entries cache.

## [Refactor] - 2025-09-13

- Internal refactoring and cleanup. Added tests.

## [Fixes] - 2025-09-09

- Handle Zed sqlite schema version 28+

## [Fixes] - 2025-09-08

- Use latest Zed sqlite schema

## [Fixes] - 2025-07-16

- Fix missing local projects

## [Fixes] - 2025-07-07

- Add `Zed Dev` app build option

## [Fixes] - 2025-04-03

- Show Git branch label based on extension preferences

## [Enhancements] - 2025-04-02

- Added a Git branch label for each project

## [Fixes] - 2025-03-25

- Fix remove recent remote projects

## [Enhancements] - 2025-03-24

- Added remove actions for single and all recent projects

## [Add support for remote projects] - 2025-03-10

- Added remote project support for `Search Recent Projects`.

## [Fixes] 2024-06-20

- Fixed an issue that the same entry is shown multiple times in the recent projects list.

## [Fixes] 2024-05-02

- Fixed issue with query to workspaces table. The workspace_location column has been renamed to local_paths.

## [Switch to builtin Zed recent projects] - 2024-03-09

- `Search Recent Projects` switched to use the builtin Zed recent projects.
- Removed `Import VS Code Projects` command.

## [Enhancements] - 2024-02-12

- `Search Recent Projects` command now allows to pin and order projects to the top of the list.
- Added preference for choosing to run commands using Zed or Zed Preview.

## ["Open With Zed" Command Update] - 2024-01-26

- `Open With Zed` command opens the current Finder folder if nothing is selected.

## [New Command] - 2023-12-23

- Add `Open New Window` command

## [Initial Version] - 2023-03-18
