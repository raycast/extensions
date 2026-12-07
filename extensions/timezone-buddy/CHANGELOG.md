# Timezone Buddy Changelog

## [Add Multiple Buddies, Import, and Sorting] - {PR_MERGE_DATE}

- Added an "Add Multiple Buddies" form (`⌘⇧N`) with a name, timezone dropdown, and optional Twitter/X handle per row; add more rows with `⌘N`
- Added a "Sort Buddies…" submenu (`⌘⇧S`) to sort by name, local time, or timezone; the new order also applies to the menu bar
- Added an "Import Buddies" action (`⌘⇧I`) to add many buddies at once by pasting one `Name, Timezone, Twitter/X handle` per line (tab-separated spreadsheet rows also work)
- Added a "Copy All Buddies" action (`⌘⇧C`) that copies your list in the same format, for backup or moving to another machine
- Timezones are matched case-insensitively, and spaces can stand in for underscores (`America/New York`)
- Names containing commas are wrapped in double quotes when copied (`"Smith, John", Europe/London`) and read back on import
- `UTC` can now be chosen as a timezone
- Buddies already in your list (same name and timezone) are skipped on import

## [Windows Keyboard Shortcuts Support] - 2026-04-03

- Added Windows-specific keyboard shortcuts (`Ctrl` equivalents) for all actions

## [Fix] - 2025-11-06

- Toggled on windows support in package.json

## [Added Windows Support] - 2025-10-30

## [New Feature] - 2025-08-06

- Added time offset functionality to view times in the future or past

## [Initial Version] - 2024-02-29

- Initial version of the extension with a command to view buddies and time for their Timezone
