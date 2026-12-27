# Changelog

## [App-first workflow and display options] - {PR_MERGE_DATE}

- Show shortcuts for the frontmost app in an Active App section and send single chords to it
- Add optional app metadata with app icons, display modes, placement options, and legacy category fallback
- Merge app menu browsing and System Settings menu discovery into Discover Shortcuts
- Add hotkey recording, special key insertion, modifier append actions, and the Add Shortcut command
- Add pinning, Pinned section ordering, searchable tag creation, and custom shortcut display/color options
- Harden duplicate detection, storage errors, exports, and macOS menu scanning

## [Category Dropdown] - 2026-09-25

- Pick an existing category from a searchable dropdown when adding or editing a shortcut
- Type a name that doesn't exist yet to create a new category

## [Initial Release] - 2026-09-01

- Browse and fuzzy-search your own custom keyboard shortcuts
- Add / edit / duplicate / delete shortcuts
- Import from JSON and merge into your library, skipping duplicates
- Discover macOS menu shortcut customizations from System Settings and review-import them
- Export to clipboard or a dated `shortcuts-<date>.json` file in `~/Downloads`
