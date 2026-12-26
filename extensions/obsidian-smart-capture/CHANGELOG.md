# Obsidian Smart Capture Changelog

## [Choose a Destination and Capture Without Opening Obsidian] - {PR_MERGE_DATE}

- Browse the selected vault for an existing Markdown note or destination folder.
- Turn off Open Obsidian After Capture to save directly to a local Markdown file.

## [Fix Capturing to an Existing Note] - 2026-12-03

- Captures to a note that already exists are now appended to it instead of only opening the note and discarding the captured text ([#24733](https://github.com/raycast/extensions/issues/24733))
- Fixed the capture link being opened twice on every capture

## [Fix Crash on Unreachable Vaults] - 2026-10-13

- Capture no longer crashes when a vault's `.obsidian/community-plugins.json` cannot be read, for example a vault on an offline network share or cloud drive (`ETIMEDOUT`) or a malformed file. Such a vault is treated as not having the Advanced URI plugin ([#31340](https://github.com/raycast/extensions/issues/31340))

## [New features] - 2025-03-10

- Add support for generating summary using AI
- Add support for including page content in the note

## [Initial Version] - 2023-08-17
