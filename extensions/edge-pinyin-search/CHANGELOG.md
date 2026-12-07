# Microsoft Edge Pinyin Search Changelog

## [Combinable Scope & Profile Filter] - {PR_MERGE_DATE}

- Separated search scope (`All` / `Open Tabs` / `Bookmarks`) and Edge Profile selection so both can be combined independently.
- Persisted both the selected scope and Edge profile across sessions.
- Added ActionPanel submenus and keyboard shortcuts (`⌘1` / `⌘2` / `⌘3`) to switch scope and Edge profile quickly.

## [Initial Version] - 2026-12-06

- Added unified search across Microsoft Edge open tabs and multi-profile bookmarks.
- Added offline Chinese Pinyin fuzzy matching (full Pinyin, initials, mixed prefixes, and polyphones).
- Added read-only local Edge favicon extraction for both public and intranet/localhost bookmarks.
